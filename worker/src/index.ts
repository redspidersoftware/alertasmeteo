import type { Env } from './env';
import type { RouteCtx } from './routes/types';
import type { ScheduledEvent, WorkerCtx } from './types';
import { DAILY_FAILS_KEY } from './config';
import { corsHeadersFor, verifySessionToken, isAllowedOrigin, rateLimitHit } from './auth';
import { createClient } from '@supabase/supabase-js';
import { getDashboardHtml } from './pages/dashboard';
import { handleApiRoutes } from './routes/api';
import { handleAuthRoutes } from './routes/auth';
import { handleTelegramWebhook } from './routes/telegram';
import { handleTestRoutes } from './routes/tests';
import { log } from './log';
import { runAlertsCheck, recordCronResult } from './alerts-check';
import { sendDailyForecastsToAll } from './daily';

export type { Env } from './env';

export default {
    async scheduled(event: ScheduledEvent, env: Env, ctx: WorkerCtx) {
        log.info('cron', 'scheduled run started', { at: new Date().toISOString() });

        // 1. Check dynamic cron interval
        try {
            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            const { data: config, error: configError } = await supabase.from('app_config').select('key, value');

            if (configError) {
                log.error('cron', 'config fetch failed', { error: configError.message });
                // Fallback: run handleAlerts anyway (con lock y contadores de fallo)
                ctx.waitUntil(runAlertsCheck(env).catch((e: { message?: string }) => log.error('cron', 'fallback check failed', { error: e?.message || String(e) })));
            } else {
                const checkIntervalMin = parseInt(config?.find(r => r.key === 'aemet_check_interval_minutes')?.value || '15', 10);
                const lastCheckTimeStr = config?.find(r => r.key === 'last_alerts_check_time')?.value || '0';
                const lastCheckTime = parseInt(String(lastCheckTimeStr).replace(/^"|"$/g, ''), 10) || 0;
                const nowMs = Date.now();

                const timeSinceLastCheckMin = (nowMs - lastCheckTime) / (1000 * 60);

                if (timeSinceLastCheckMin >= checkIntervalMin) {
                    log.info('cron', 'alerts check due', { sinceMin: Number(timeSinceLastCheckMin.toFixed(2)), intervalMin: checkIntervalMin });
                    // Lock con TTL + contadores de fallo/aviso dentro de runAlertsCheck
                    ctx.waitUntil(runAlertsCheck(env));
                } else {
                    log.info('cron', 'alerts check skipped by interval', { sinceMin: Number(timeSinceLastCheckMin.toFixed(2)), intervalMin: checkIntervalMin });
                }

                // 2. Dynamic Daily Forecast Check
                const targetTime = config?.find(r => r.key === 'daily_forecast_time')?.value || '08:30';
                const lastSentId = (config?.find(r => r.key === 'last_daily_sent_id')?.value || '').toString().replace(/^"|"$/g, '');

                const now = new Date();
                const madridFmt = new Intl.DateTimeFormat('es-ES', {
                    timeZone: 'Europe/Madrid',
                    hour: '2-digit', minute: '2-digit',
                    year: 'numeric', month: '2-digit', day: '2-digit',
                    hour12: false
                });

                const parts = madridFmt.formatToParts(now);
                const hour = parts.find(p => p.type === 'hour')?.value;
                const minute = parts.find(p => p.type === 'minute')?.value;
                const day = parts.find(p => p.type === 'day')?.value;
                const month = parts.find(p => p.type === 'month')?.value;
                const year = parts.find(p => p.type === 'year')?.value;

                const currentTimeStr = `${hour}:${minute}`;
                const currentDateStr = `${day}/${month}/${year}`;
                const currentTargetId = `${currentDateStr} ${targetTime}`;

                log.info('cron', 'daily automation check', { time: currentTimeStr, target: targetTime, lastSentId });

                if (currentTimeStr >= targetTime && lastSentId !== currentTargetId) {
                    log.info('cron', 'daily forecast due', { target: targetTime });
                    ctx.waitUntil((async () => {
                        try {
                            const result = await sendDailyForecastsToAll(env);
                            if (result.success) {
                                const { error: upsertErr } = await supabase.from('app_config').upsert({ key: 'last_daily_sent_id', value: currentTargetId }, { onConflict: 'key' });
                                if (upsertErr) {
                                    log.error('cron', 'daily forecast: last_sent_id update failed', { error: upsertErr.message, id: currentTargetId });
                                } else {
                                    log.info('cron', 'daily forecast sent', { id: currentTargetId, count: result.count });
                                }
                                await recordCronResult(supabase, env, { scope: 'daily-forecast', counterKey: DAILY_FAILS_KEY, ok: true });
                            } else {
                                await recordCronResult(supabase, env, { scope: 'daily-forecast', counterKey: DAILY_FAILS_KEY, ok: false, error: result.message || 'distribution failed' });
                            }
                        } catch (err) {
                            await recordCronResult(supabase, env, { scope: 'daily-forecast', counterKey: DAILY_FAILS_KEY, ok: false, error: err?.message || String(err) });
                        }
                    })());
                }

            }
        } catch (err) {
            log.error('cron', 'scheduled run failed', { error: err?.message || String(err) });
        }
    },

    // Proxy fetch to decorate all responses with dynamic CORS headers
    async fetch(request: Request, env: Env, ctx: WorkerCtx) {
        // Lista blanca: solo se refleja el Origin si está permitido; si no, la
        // respuesta viaja sin Access-Control-Allow-Origin y el navegador la bloquea.
        const corsHeaders = corsHeadersFor(request, env);

        if (request.method === 'OPTIONS') {
            return new Response(null, {
                status: 204,
                headers: corsHeaders
            });
        }

        try {
            const response = await this.handleRequest(request, env, ctx);

            // If it's a redirect, handle it gracefully for cross-site fetches that expect JSON
            const accept = request.headers.get('Accept') || '';
            const contentType = request.headers.get('Content-Type') || '';
            const isApiRequest = accept.includes('application/json') || contentType.includes('application/json');

            if (response.status === 302 && isApiRequest) {
                const location = response.headers.get('Location');
                return new Response(JSON.stringify({ success: true, redirect: location }), {
                    status: 200,
                    headers: {
                        'Content-Type': 'application/json',
                        ...corsHeaders
                    }
                });
            }

            const newHeaders = new Headers(response.headers);
            // Puerta única: lo que lleve el handler (p. ej. algún '*' heredado)
            // se elimina y solo se reinserta si el Origin está permitido.
            newHeaders.delete('Access-Control-Allow-Origin');
            newHeaders.delete('Access-Control-Allow-Credentials');
            for (const [key, value] of Object.entries(corsHeaders)) {
                newHeaders.set(key, value);
            }

            return new Response(response.body, {
                status: response.status,
                statusText: response.statusText,
                headers: newHeaders
            });
        } catch (err) {
            return new Response(JSON.stringify({ success: false, message: err.message }), {
                status: 500,
                headers: {
                    'Content-Type': 'application/json',
                    ...corsHeaders
                }
            });
        }
    },


    async handleRequest(request: Request, env: Env, ctx: WorkerCtx) {
        const url = new URL(request.url);
        const pathname = url.pathname;

        // CORS con lista blanca disponible para todos los handlers de esta función.
        // `origin` se conserva con su semántica original ('*' si no viene Origin)
        // porque varios handlers lo usan para decidir JSON vs. redirect.
        // El secret se valida donde se usa (login y verificación de sesión) para no
        // tumbar rutas públicas como /api/alerts o el webhook de Telegram.
        const origin = request.headers.get('Origin') || '*';
        const corsHeaders = corsHeadersFor(request, env);

        // CORS preflight requests (en la práctica ya lo contesta el wrapper `fetch`)
        if (request.method === 'OPTIONS') {
            return new Response(null, {
                status: 204,
                headers: corsHeaders
            });
        }

        const rc: RouteCtx = { request, url, pathname, env, ctx, origin, corsHeaders };

        const authResponse = await handleAuthRoutes(rc);
        if (authResponse) return authResponse;

        // --- Session validation ---
        let sessionToken = '';

        // 1. Try to read from Authorization header
        const authHeader = request.headers.get('Authorization') || '';
        if (authHeader.startsWith('Bearer ')) {
            sessionToken = authHeader.substring(7);
        } else {
            // 2. Try to read from Cookie header
            const cookieHeader = request.headers.get('Cookie') || '';
            const sessionMatch = cookieHeader.match(/session=([^;]+)/);
            if (sessionMatch) {
                sessionToken = decodeURIComponent(sessionMatch[1]);
            }
        }

        let isAuthed = false;

        if (sessionToken) {
            try {
                const check = await verifySessionToken(sessionToken, env);
                isAuthed = check.ok;
                if (!check.ok) log.warn('auth', 'session rejected', { path: pathname, reason: check.reason });
            } catch (err) {
                log.error('auth', 'session validation error', { path: pathname, error: err?.message });
                isAuthed = false;
            }
        } else {
            if (pathname !== '/login' && pathname !== '/map-image.png' && !pathname.startsWith('/api/telegram')) {
                console.warn(`[Auth] No session token found in Cookie or Authorization header for ${pathname}`);
            }
        }

        const isPushRoute = pathname === '/api/push-public-key' || pathname === '/api/push-subscribe' || pathname === '/api/push-unsubscribe';
        const isPushMutation = pathname === '/api/push-subscribe' || pathname === '/api/push-unsubscribe';
        // Predicción nacional: la pide la home (la app no tiene sesión aquí)
        const isPublicRead = pathname === '/api/national-prediction';

        /* ── Rutas públicas: solo desde orígenes de la lista blanca ──
           El navegador siempre envía Origin en una petición cruzada, así que
           una página ajena (o un cliente sin Origin en las rutas que cambian
           datos) queda fuera. Además, cada IP tiene techo de peticiones por
           minuto (persistente en app_config) para que nadie pueda martillear
           el Worker ni agotar las llamadas a AEMET. */
        if (isPushMutation || isPublicRead) {
            const reqOrigin = request.headers.get('Origin');
            const originOk = reqOrigin ? isAllowedOrigin(reqOrigin, env) : !isPushMutation;
            if (!originOk) {
                log.warn('security', 'public route rejected: origin not allowed', { path: pathname, origin: reqOrigin || 'ninguno' });
                return new Response(JSON.stringify({ success: false, message: 'Origen no permitido' }), {
                    status: 403, headers: { 'Content-Type': 'application/json', ...corsHeaders },
                });
            }

            const clientIp = (request.headers.get('CF-Connecting-IP') || 'desconocida').slice(0, 64);
            const ipKey = (prefix: string) => (prefix + clientIp.replace(/[^0-9a-z.:[\]-]/gi, '')).slice(0, 96);
            const supabaseForLimit = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            const max = isPushMutation ? 10 : 30; // por minuto e IP
            const retryAfter = await rateLimitHit(supabaseForLimit, ipKey(isPushMutation ? 'push_req_ip_' : 'pred_req_ip_'), max);
            if (retryAfter > 0) {
                log.warn('security', 'public route rate limited', { path: pathname, ip: clientIp, retryAfter });
                return new Response(JSON.stringify({ success: false, message: 'Demasiadas peticiones. Inténtalo de nuevo en unos segundos.' }), {
                    status: 429, headers: { 'Content-Type': 'application/json', 'Retry-After': String(retryAfter), ...corsHeaders },
                });
            }
        }

        // Nota: antes había aquí una lista `isTestRoute` que dejaba sin sesión
        // /test-cron, /test-notify-only, /test-summary y /test-telegram-summary
        // (cualquiera podía lanzar el cron real o enviar el resumen al canal de
        // Telegram). El panel pasa por el proxy admin-worker, que sí autentica
        // contra el Worker, así que ahora también exigen sesión.
        if (!isAuthed && pathname !== '/map-image.png' && pathname !== '/api/telegram-webhook' && !isPushRoute && !isPublicRead) {
            if (origin !== '*') {
                return new Response(JSON.stringify({ success: false, message: 'Unauthenticated' }), {
                    status: 401,
                    headers: {
                        'Content-Type': 'application/json',
                        ...corsHeaders
                    }
                });
            }
            return new Response(null, { status: 302, headers: { 'Location': '/login' } });
        }

        const telegramResponse = await handleTelegramWebhook(rc);
        if (telegramResponse) return telegramResponse;

        const testResponse = await handleTestRoutes(rc);
        if (testResponse) return testResponse;

        const apiResponse = await handleApiRoutes(rc);
        if (apiResponse) return apiResponse;

        return new Response(getDashboardHtml(), { headers: { 'Content-Type': 'text/html; charset=utf-8' } });

    }
};
