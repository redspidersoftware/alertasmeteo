import type { RouteCtx } from './types';
import type { AlertRow } from '../types';
import { buildPushPayload } from '@block65/webcrypto-web-push';
import { createClient } from '@supabase/supabase-js';
import { fetchAemetFullPrediction, getActiveAlertsMapUrl } from '../maps';
import { getDashboardHtml } from '../pages/dashboard';
import { handleAlerts } from '../alerts-check';
import { log } from '../log';
import { sendDailySummary, sendDailyForecastsToAll, sendTestMapEmail } from '../daily';
import { sendTestEmail } from '../senders';
import { sendUserNotifications, sendTelegramSummary } from '../notifications';
import { severityLabel, severityEmoji } from '../severity';

/* Caché en memoria de la predicción nacional (AEMET) para `/api/national-prediction`:
   la pide la home en cada visita y AEMET tiene cupo de llamadas. Caduca a los
   10 min; si AEMET falla se sirve el último texto bueno (marcado `stale`).
   El primario es la Cache API de Cloudflare (sobrevive entre isolates); este
   caché de módulo es el respaldo si no hay Cache API disponible. */
const NATIONAL_PREDICTION_TTL_MS = 10 * 60 * 1000;
const NATIONAL_PREDICTION_CACHE_URL = 'https://cache.internal/api/national-prediction';
let nationalPredictionCache: { text: string; at: number } | null = null;

/* Tipado mínimo de la Cache API del runtime (el proyecto no incluye
   @cloudflare/workers-types): `caches.default` existe en producción. */
declare const caches: {
    default: {
        match(key: Request): Promise<Response | undefined>;
        put(key: Request, response: Response): Promise<void>;
    };
};

export async function handleTestRoutes(rc: RouteCtx): Promise<Response | null> {
    const { request, url, pathname, env, ctx, corsHeaders } = rc;
        // --- Protected routes ---
        if (pathname === '/') {
            return new Response(getDashboardHtml(), { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
        }

        if (pathname === '/test-email') {
            const alertId = url.searchParams.get('id');
            const email = url.searchParams.get('email') || "ochentainueve@gmail.com";
            if (!alertId) return new Response("Error: Missing id parameter", { status: 400 });
            const result = await sendTestEmail(alertId, email, env);
            return new Response(result.success ? "Success: Test email sent" : `Error: ${result.message}`);
        }

        if (pathname === '/test-push') {
            const email = url.searchParams.get('email');
            const alertId = url.searchParams.get('id');
            
            if (!email) {
                return new Response("Error: Missing email parameter", { status: 400 });
            }

            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

            // 1. Find user in public users table
            const { data: user, error: userError } = await supabase
                .from('users')
                .select('id')
                .eq('email', email)
                .maybeSingle();

            if (userError || !user) {
                return new Response(`Error: User not found for email ${email} (${userError?.message || ''})`, { status: 404 });
            }

            // 2. Fetch push subscriptions
            const { data: subscriptions, error: subError } = await supabase
                .from('push_subscriptions')
                .select('endpoint, p256dh, auth')
                .eq('user_id', user.id);

            if (subError) {
                return new Response(`Error fetching subscriptions: ${subError.message}`, { status: 500 });
            }

            if (!subscriptions || subscriptions.length === 0) {
                return new Response(`Error: No active PWA push subscriptions found for email ${email}. Register the device in the app settings first.`, { status: 400 });
            }

            // 3. Find alert
            let alert: AlertRow | null = null;
            if (alertId) {
                const { data: dbAlert } = await supabase
                    .from('weather_alerts')
                    .select('*')
                    .eq('aemet_id', alertId)
                    .maybeSingle();
                alert = dbAlert;
            }

            if (!alert) {
                // Get latest active alert from DB
                const now = new Date().toISOString();
                const { data: activeAlerts } = await supabase
                    .from('weather_alerts')
                    .select('*')
                    .gt('expires', now)
                    .order('severity', { ascending: false })
                    .limit(1);

                if (activeAlerts && activeAlerts.length > 0) {
                    alert = activeAlerts[0];
                }
            }

            // Fallback: Dummy test alert if none exists
            if (!alert) {
                alert = {
                    aemet_id: 'test-push',
                    event: 'Simulación de Tormenta',
                    severity: 'Severe',
                    area_desc: 'Toda España (Simulada)',
                    effective: new Date().toISOString(),
                    expires: new Date(Date.now() + 3600000).toISOString()
                };
            }

            // 5. Send push notification
            const label = severityLabel(alert.severity);
            const emoji = severityEmoji(alert.severity);
            const title = `🚨 Test: Alerta de ${alert.event}`;
            const body = `${emoji} ${label} en ${alert.area_desc}. Vigente hasta las ${new Date(alert.expires).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' })}.`;

            let successCount = 0;
            const expiredEndpoints: string[] = [];

            for (const sub of subscriptions) {
                try {
                    const pushMessage = {
                        data: {
                            title,
                            body,
                            icon: '/icons/icon-192x192.png',
                            badge: '/icons/icon-72x72.png',
                            tag: 'test-alert',
                            renotify: true,
                            data: { url: '/' }
                        }
                    };
                    const pushSub = {
                        endpoint: sub.endpoint,
                        expirationTime: null,
                        keys: { auth: sub.auth, p256dh: sub.p256dh }
                    };
                    const vapid = {
                        subject: 'mailto:' + env.GMAIL_USER,
                        publicKey: env.VAPID_PUBLIC_KEY,
                        privateKey: env.VAPID_PRIVATE_KEY
                    };

                    const { headers: pushHeaders, method: pushMethod, body: pushBody } = await buildPushPayload(pushMessage, pushSub, vapid);

                    const res = await fetch(sub.endpoint, { method: pushMethod, headers: pushHeaders, body: pushBody });

                    if (res.ok) {
                        successCount++;
                        console.log(`[TestPush] Push sent successfully to endpoint ${sub.endpoint.substring(0, 60)}...`);
                    } else {
                        console.error(`[TestPush] Server returned status ${res.status} for ${sub.endpoint.substring(0, 60)}...`);
                        if (res.status === 410 || res.status === 404) {
                            expiredEndpoints.push(sub.endpoint);
                        }
                    }
                } catch (pushErr) {
                    console.error(`[TestPush] Failed sending push to ${sub.endpoint.substring(0, 60)}...: Error: ${pushErr.message}`);
                }
            }

            // Cleanup expired
            if (expiredEndpoints.length > 0) {
                await supabase.from('push_subscriptions').delete().in('endpoint', expiredEndpoints);
            }

            return new Response(`Success: Sent ${successCount}/${subscriptions.length} test push notifications to ${email}`);
        }


        if (pathname === '/test-active-alerts') {
            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            const now = new Date().toISOString();
            const { data, error } = await supabase
                .from('weather_alerts')
                .select('id, aemet_id, severity, msg_type, area_desc, effective, expires')
                .gt('expires', now)
                .order('severity', { ascending: false });

            if (error) return new Response(`Error: ${error.message}`, { status: 500 });
            return new Response(JSON.stringify(data, null, 2), { headers: { 'Content-Type': 'application/json' } });
        }

        if (pathname === '/test-info') {
            const alertId = url.searchParams.get('id');
            if (!alertId) return new Response("Error: Missing id parameter", { status: 400 });
            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            let { data, error } = await supabase.from('weather_alerts').select('*').eq('aemet_id', alertId).single();
            if (error || !data) {
                const { data: data2, error: error2 } = await supabase.from('weather_alerts').select('*').eq('id', alertId).single();
                data = data2; error = error2;
            }
            if (error || !data) return new Response(`Error: Alert ${alertId} not found`, { status: 404 });
            return new Response(JSON.stringify(data, null, 2), { headers: { 'Content-Type': 'application/json' } });
        }

        if (pathname === '/test-push-notification') {
            const userId = url.searchParams.get('userId');
            const alertId = url.searchParams.get('alertId');
            if (!userId || !alertId) return new Response("Error: Missing userId or alertId", { status: 400 });

            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            let { data: alert } = await supabase.from('weather_alerts').select('*').eq('aemet_id', alertId).single();
            if (!alert) {
                const { data: alert2 } = await supabase.from('weather_alerts').select('*').eq('id', alertId).single();
                alert = alert2;
            }
            if (!alert) return new Response(`Error: Alert ${alertId} not found`, { status: 404 });

            const { data: subscriptions } = await supabase.from('push_subscriptions').select('endpoint, p256dh, auth').eq('user_id', userId);
            if (!subscriptions || subscriptions.length === 0) return new Response(`Error: No push subscriptions found for user ${userId}`, { status: 404 });

            const label = severityLabel(alert.severity);
            const emoji = severityEmoji(alert.severity, '🔔');
            const title = `${emoji} MeteoAlerta España`;
            const body = `${label}: ${alert.event} en ${alert.area_desc}`;

            let successCount = 0;
            const pushMessage = {
                data: {
                    title, body, icon: '/icons/icon-192x192.png', badge: '/icons/icon-72x72.png', url: 'https://alertasmeteo.vercel.app/'
                }
            };
            const vapid = {
                subject: 'mailto:' + (env.GMAIL_USER || 'admin@localhost'), publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY
            };

            for (const sub of subscriptions) {
                const pushSub = {
                    endpoint: sub.endpoint, expirationTime: null, keys: { auth: sub.auth, p256dh: sub.p256dh }
                };
                try {
                    const { headers: pushHeaders, method: pushMethod, body: pushBody } = await buildPushPayload(pushMessage, pushSub, vapid);
                    const res = await fetch(sub.endpoint, { method: pushMethod, headers: pushHeaders, body: pushBody });
                    if (res.ok) successCount++;
                } catch (_e) {}
            }
            return new Response(`Exito: Se enviaron ${successCount}/${subscriptions.length} notificaciones push al dispositivo del usuario.`, { status: 200 });
        }

        /* 
        if (pathname === '/test-whatsapp') {
            const alertId = url.searchParams.get('id');
            const phone = url.searchParams.get('phone') || "630459167";
            if (!alertId) return new Response("Error: Missing id parameter", { status: 400 });
            const result = await sendTestWhatsApp(alertId, phone, env);
            return new Response(result.success ? "Success: WhatsApp sent" : `Error: ${result.message}`);
        }

        if (pathname === '/test-full-prediction-wa') {
            const phone = url.searchParams.get('phone') || "630459167";
            const result = await sendIntegratedWhatsAppPrediction(phone, env);
            return new Response(result.success ? "Success: Integrated WhatsApp sent" : `Error: ${result.message}`);
        }
        */

        if (pathname === '/test-cron') {
            // Use waitUntil so the response returns immediately and the Worker keeps processing in background
            ctx.waitUntil(handleAlerts(env).catch((e: { message?: string }) => log.error('cron', 'manual test-cron failed', { error: e?.message || String(e) })));
            return new Response("Processing started in background. Check /logs in ~30s for results.");
        }

        // Test endpoint: send notifications for alerts already in DB (no AEMET download needed)
        if (pathname === '/test-notify-only') {
            // Return response IMMEDIATELY before any async work so the Worker doesn't time out
            ctx.waitUntil((async () => {
                try {
                    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
                    const { data: alerts } = await supabase.from('weather_alerts').select('*');
                    if (!alerts || alerts.length === 0) {
                        console.log('[test-notify-only] No alerts in DB.');
                        return;
                    }
                    console.log(`[test-notify-only] Sending notifications for ${alerts.length} alerts...`);
                    await sendUserNotifications(alerts, env);
                    console.log('[test-notify-only] Done.');
                } catch (e) {
                    console.error('[test-notify-only] Error:', e.message);
                }
            })());
            return new Response('Processing started in background. Check /logs in ~30s.');
        }


        if (pathname === '/test-summary') {
            const result = await sendDailySummary(env);
            return new Response(result.success ? "Success: Summary sent" : `Error: ${result.message}`);
        }

        if (pathname === '/test-telegram-summary') {
            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            const { data: finalAlerts, error } = await supabase.from('weather_alerts').select('*');
            if (error || !finalAlerts) return new Response(`Error fetching alerts: ${error?.message}`, { status: 500 });
            
            const { data: config } = await supabase.from('app_config').select('key, value').in('key', ['telegram_summary_levels']);
            let targetLevels = ['orange', 'red'];
            if (config) {
                const levelsConf = config.find(c => c.key === 'telegram_summary_levels');
                if (levelsConf && levelsConf.value) {
                    try { targetLevels = JSON.parse(levelsConf.value); } catch(_e) {}
                }
            }
            
            await sendTelegramSummary(finalAlerts, env, targetLevels);
            return new Response("Success: Test Telegram Summary sent");
        }

        if (pathname === '/test-daily-forecast-telegram') {
            const result = await sendDailyForecastsToAll(env, 'telegram');
            if (result.success) {
                // We don't update last_daily_sent_date here so it doesn't block the real cron
                return new Response(`Success: Telegram daily forecast sent to ${result.count} users.`);
            }
            return new Response(`Error: ${result.message}`, { status: 500 });
        }

        if (pathname === '/test-daily-forecast') {
            const result = await sendDailyForecastsToAll(env, 'all');
            if (result.success) {
                // If manual trigger, we optionally update the date so it doesn't run again today
                const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
                const madridFmt = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric' });
                const currentDateStr = madridFmt.format(new Date());
                await supabase.from('app_config').upsert({ key: 'last_daily_sent_date', value: currentDateStr }, { onConflict: 'key' });
                return new Response(`Success: Daily forecast sent to ${result.count} users.`);
            }
            return new Response(`Error: ${result.message}`, { status: 500 });
        }

        if (pathname === '/test-map') {
            const email = url.searchParams.get('email') || "ochentainueve@gmail.com";
            const result = await sendTestMapEmail(email, url.origin, env);
            return new Response(result.success ? "Success: Map email sent" : `Error: ${result.message}`);
        }

        if (pathname === '/test-national-prediction') {
            try {
                const text = await fetchAemetFullPrediction(env);
                return new Response(JSON.stringify({ success: true, text }), { headers: { 'Content-Type': 'application/json' } });
            } catch (err) {
                return new Response(JSON.stringify({ success: false, message: err.message }), { status: 500, headers: { 'Content-Type': 'application/json' } });
            }
        }

        // --- Predicción nacional para la home (ruta pública) ---
        // Deuda técnica «key de AEMET en el frontend»: la web ya no llama a AEMET
        // desde el navegador, pide el texto aquí y la clave se queda en el Worker.
        if (pathname === '/api/national-prediction' && request.method === 'GET') {
            const ok = (body: Record<string, unknown>, status = 200) => new Response(JSON.stringify(body), {
                status, headers: { 'Content-Type': 'application/json', ...corsHeaders },
            });
            const cacheKey = new Request(NATIONAL_PREDICTION_CACHE_URL, { method: 'GET' });

            // 1) Cache API de Cloudflare: vive entre isolates → un fallo
            //    puntual de AEMET no deja a la home sin predicción.
            try {
                const hit = await caches.default.match(cacheKey);
                if (hit) return ok({ success: true, text: await hit.text(), cached: true });
            } catch { /* sin Cache API (p. ej. wrangler dev) → siguiente nivel */ }

            // 2) Caché de este isolate
            if (nationalPredictionCache && Date.now() - nationalPredictionCache.at < NATIONAL_PREDICTION_TTL_MS) {
                return ok({ success: true, text: nationalPredictionCache.text, cached: true });
            }

            try {
                const text = await fetchAemetFullPrediction(env);
                nationalPredictionCache = { text, at: Date.now() };
                try {
                    ctx.waitUntil(caches.default.put(cacheKey, new Response(text, {
                        headers: { 'Cache-Control': 'public, max-age=600' },
                    })).catch(() => { /* no crítico */ }));
                } catch { /* sin Cache API */ }
                return ok({ success: true, text });
            } catch (err) {
                // Sin texto previo: error real. Con texto previo: se sirve ese
                // (caducado) para no dejar la home sin predicción por un fallo puntual.
                if (nationalPredictionCache) {
                    log.warn('aemet', 'national prediction failed, serving stale cache', { error: err?.message });
                    return ok({ success: true, text: nationalPredictionCache.text, stale: true });
                }
                return ok({ success: false, message: err.message }, 502);
            }
        }

        if (pathname === '/test-image') {
            const mapUrl = await getActiveAlertsMapUrl(env);
            return new Response(JSON.stringify({ success: true, url: mapUrl }), { headers: { 'Content-Type': 'application/json' } });
        }

        if (pathname === '/map-image.png') {
            try {
                const mapUrl = await getActiveAlertsMapUrl(env);
                const imageResponse = await fetch(mapUrl);

                if (!imageResponse.ok) {
                    return new Response(`Error fetching map image: ${imageResponse.status} ${imageResponse.statusText}`, { status: 500 });
                }

                const imageBuffer = await imageResponse.arrayBuffer();
                return new Response(imageBuffer, {
                    headers: {
                        'Content-Type': 'image/png',
                        'Cache-Control': 'public, max-age=300'
                    }
                });
            } catch (err) {
                return new Response(`Proxy error: ${err.message}`, { status: 500 });
            }
        }



    return null;
}
