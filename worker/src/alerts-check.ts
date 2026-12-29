import type { AemetMetaResponse, AlertRow } from './types';
import type { Env } from './env';
import type { SupabaseRT } from './config';
import { cfgGet, ALERTS_LOCK_KEY, cfgSet, ALERTS_LOCK_TTL_MS, ALERTS_FAILS_KEY, FAIL_ALERT_THRESHOLD, FAIL_ALERT_EVERY, DAILY_SUMMARY_FAILS_KEY } from './config';
import { createClient } from '@supabase/supabase-js';
import { fetchWithRetry } from './maps';
import { getMailTransport } from './emails';
import { log } from './log';
import { sendDailySummary } from './daily';
import { sendTelegramMessage } from './senders';
import { sendTelegramSummary, sendUserNotifications } from './notifications';

export async function runAlertsCheck(env: Env): Promise<void> {
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
    const now = Date.now();

    const lockRaw = await cfgGet(supabase, ALERTS_LOCK_KEY);
    const lockUntil = parseInt(lockRaw || '0', 10) || 0;
    if (now < lockUntil) {
        log.warn('cron', 'alerts check skipped: previous run still in progress', { lockUntil: new Date(lockUntil).toISOString() });
        return;
    }

    // Reclamar lock y marcar inicio ANTES de trabajar (aunque el proceso muera, el TTL lo libera)
    await cfgSet(supabase, ALERTS_LOCK_KEY, String(now + ALERTS_LOCK_TTL_MS), 'Fin (ms) del lock del cron de alertas; TTL 10 min');
    await cfgSet(supabase, 'last_alerts_check_time', String(now), 'Inicio (ms) de la última comprobación de alertas AEMET');

    try {
        await handleAlerts(env);
        await recordCronResult(supabase, env, { scope: 'alerts', counterKey: ALERTS_FAILS_KEY, ok: true });
    } catch (err) {
        await recordCronResult(supabase, env, { scope: 'alerts', counterKey: ALERTS_FAILS_KEY, ok: false, error: err?.message || String(err) });
    } finally {
        await cfgSet(supabase, ALERTS_LOCK_KEY, '0', 'Fin (ms) del lock del cron de alertas; TTL 10 min');
    }
}

export async function recordCronResult(
    supabase: SupabaseRT,
    env: Env,
    opts: { scope: string; counterKey: string; ok: boolean; error?: string }
): Promise<void> {
    const { scope, counterKey, ok, error } = opts;

    if (ok) {
        const prevRaw = await cfgGet(supabase, counterKey);
        const prev = prevRaw === null ? 0 : (parseInt(prevRaw || '0', 10) || 0);
        if (prev > 0) await cfgSet(supabase, counterKey, '0', 'Fallos consecutivos del cron (reset al recuperarse)');
        log.info('cron', `${scope}: OK`, prev > 0 ? { recoveredAfterFails: prev } : undefined);
        return;
    }

    const prevRaw = await cfgGet(supabase, counterKey);
    if (prevRaw === null) {
        // Sin persistencia posible (Supabase caído): avisamos en cuanto haya un fallo
        log.error('cron', `${scope}: failed (no se pudo persistir el contador)`, { error });
        await notifyCronFailure(env, scope, 1, error || 'error desconocido');
        return;
    }

    const count = (parseInt(prevRaw || '0', 10) || 0) + 1;
    await cfgSet(supabase, counterKey, String(count), 'Fallos consecutivos del cron');
    log.error('cron', `${scope}: failed`, { consecutive: count, error });
    if (count === FAIL_ALERT_THRESHOLD || count % FAIL_ALERT_EVERY === 0) {
        await notifyCronFailure(env, scope, count, error || 'error desconocido');
    }
}

export async function notifyCronFailure(env: Env, scope: string, consecutive: number, error: string): Promise<void> {
    const text = `⚠️ MeteoAlerta — el cron "${scope}" falla ${consecutive} veces seguidas\n\n` +
        `Error: ${error}\n` +
        `Hora: ${new Date().toLocaleString('es-ES', { timeZone: 'Europe/Madrid' })}\n\n` +
        `Revisa los logs del Worker en el dashboard de Cloudflare.`;
    log.warn('cron', 'sending failure alert', { scope, consecutive });

    // 1) Telegram (chat de administración del propio Worker)
    if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
        try {
            const r = await sendTelegramMessage(env.TELEGRAM_CHAT_ID, text, env, ''); // sin parse_mode: el error puede contener caracteres Markdown
            if (r.success) return;
            log.warn('cron', 'telegram alert failed', { message: r.message });
        } catch (e) {
            log.warn('cron', 'telegram alert error', { error: e?.message });
        }
    }

    // 2) Fallback: email al administrador (GMAIL_USER es el buzón remitente)
    if (env.GMAIL_USER && env.GMAIL_PASS) {
        try {
            const transporter = getMailTransport(env);
            await transporter.sendMail({
                from: `"MeteoAlerta" <${env.GMAIL_USER}>`,
                to: env.GMAIL_USER,
                subject: `⚠️ Cron de MeteoAlerta fallando (${scope}: ${consecutive}×)`,
                text,
            });
            log.info('cron', 'failure alert sent by email', { scope, consecutive });
            return;
        } catch (e) {
            log.error('cron', 'email alert failed', { error: e?.message });
        }
    }

    log.error('cron', 'no channel available for failure alert', { scope, consecutive });
}

export async function handleAlerts(env: Env) {
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

    log.info('alerts', 'check started', { telegram: Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) });

    try {
        // 1. Get the latest alerts URL from AEMET (with retry support)
        const aemetUrl = `https://opendata.aemet.es/opendata/api/avisos_cap/ultimoelaborado/area/esp`;
        const response = await fetchWithRetry(aemetUrl, {
            headers: { 'api_key': env.AEMET_API_KEY }
        }, env);

        if (!response.ok) {
            throw new Error(`AEMET API error: ${response.statusText}`);
        }

        const data = await response.json() as AemetMetaResponse;
        if (data.estado !== 200) {
            throw new Error(`AEMET API returned status ${data.estado}: ${data.descripcion}`);
        }
        if (!data.datos) {
            throw new Error('AEMET API: No data URL found');
        }

        // 2. Fetch the actual data (TAR file with XMLs) (with retry support)
        const actualDataResponse = await fetchWithRetry(data.datos, {}, env);
        if (!actualDataResponse.ok) {
            throw new Error(`Failed to fetch final data: ${actualDataResponse.statusText}`);
        }

        // Since the result is a TAR file, we treat it as text and "fish out" the XML tags.
        // This is much faster and lighter for a Worker than a full TAR library.
        const rawText = await actualDataResponse.text();
        console.log("Processing AEMET raw data...");

        // Find all <info> blocks in the TAR file
        const infoBlocks = rawText.match(/<info>[\s\S]*?<\/info>/g) || [];

        if (infoBlocks.length === 0) {
            console.log("No alerts found in the AEMET response.");
            return;
        }

        const now = new Date().toISOString();

        const alertsToUpsert = infoBlocks.map((block, index): AlertRow | null => {
            const getTagValue = (tag: string) => {
                const match = block.match(new RegExp(`<${tag}>([^<]+)<\/${tag}>`));
                return match ? match[1].trim() : null;
            };

            const event = getTagValue('event');
            const effective = getTagValue('effective');
            const areaDesc = getTagValue('areaDesc');

            const language = getTagValue('language') || 'es-ES';

            const severity = getTagValue('severity');
            const expires = getTagValue('expires');

            // Extraer TODOS los polígonos del área
            // El formato de AEMET es <polygon>lat,lon lat,lon ...</polygon>
            // Pueden existir múltiples etiquetas <polygon> para una sola alerta
            const polygonsMatch = block.match(/<polygon>([\s\S]*?)<\/polygon>/g);
            const allPolygons = polygonsMatch ? polygonsMatch.map(p => p.replace(/<\/?polygon>/g, '').trim()) : [];
            const rawPolygon = allPolygons.length > 0 ? allPolygons[0] : null;

            if (!event) return null;

            // Unique ID: event, severity, area and expires.
            const aemet_id = `alert-${event}-${severity}-${areaDesc}-${expires}`.replace(/\s+/g, '-');

            return {
                aemet_id,
                sent: new Date().toISOString(),
                status: 'Actual',
                msg_type: 'Alert',
                event: event,
                severity: severity,
                effective: effective,
                expires: expires,
                headline: getTagValue('headline'),
                description: getTagValue('description'),
                instruction: getTagValue('instruction'),
                area_desc: areaDesc,
                raw_json: {
                    extracted: true,
                    block_index: index,
                    language,
                    polygon: rawPolygon,
                    polygons: allPolygons
                }
            };
        }).filter((alert): alert is AlertRow => {
            if (!alert) return false;

            // Filter out already expired alerts to avoid duplicate notifications
            // if they were already deleted from the DB in a previous run.
            if (alert.expires && new Date(alert.expires).getTime() <= new Date(now).getTime()) return false;

            // Filter by language: only Spanish as requested
            if (alert.raw_json?.language !== 'es-ES') return false;

            const severity = alert.severity?.toLowerCase();
            // Moderate = Yellow, Severe = Orange, Extreme = Red
            const isCorrectSeverity = severity === 'moderate' || severity === 'severe' || severity === 'extreme';
            if (!isCorrectSeverity) return false;

            return true;
        });

        // Deduplicate alerts by aemet_id before upserting to avoid Supabase error:
        // "ON CONFLICT DO UPDATE command cannot affect row a second time"
        const uniqueAlertsMap = new Map<string, AlertRow>();
        alertsToUpsert.forEach(alert => {
            uniqueAlertsMap.set(alert.aemet_id, alert);
        });

        const finalAlerts = Array.from(uniqueAlertsMap.values());

        if (finalAlerts.length === 0) {
            console.log("No valid alerts (Moderate/Severe/Extreme) found in this batch.");
            // We still proceed to cleanup expired alerts and check for notifications,
            // but there's nothing to upsert or send emails for.
        }

        // 3.5 Identify NEW alerts (those not yet in Supabase) to avoid duplicate emails
        const { data: existingAlerts } = await supabase
            .from('weather_alerts')
            .select('aemet_id')
            .in('aemet_id', finalAlerts.map(a => a.aemet_id));

        const existingIds = new Set(existingAlerts?.map(a => a.aemet_id) || []);
        const newAlerts = finalAlerts.filter(a => !existingIds.has(a.aemet_id));

        log.info('alerts', 'batch processed', { active: finalAlerts.length, new: newAlerts.length });

        // 4. Save/Update everything in Supabase
        const { error } = await supabase
            .from('weather_alerts')
            .upsert(finalAlerts, { onConflict: 'aemet_id' });

        if (error) {
            console.error("Error upserting alerts to Supabase:", error.message);
        } else {
            console.log(`Successfully upserted ${finalAlerts.length} alerts.`);
        }

        // 5. Cleanup expired alerts
        const { error: deleteError } = await supabase
            .from('weather_alerts')
            .delete()
            .lt('expires', now);

        if (deleteError) {
            console.error("Error cleaning up expired alerts:", deleteError.message);
        } else {
            console.log("Expired alerts cleaned up.");
        }

        // 6. Send Notifications
        const nowMadrid = new Date();
        const madridHour = parseInt(new Intl.DateTimeFormat('es-ES', {
            timeZone: 'Europe/Madrid',
            hour: 'numeric',
            hour12: false
        }).format(nowMadrid));

        const madridMinute = parseInt(new Intl.DateTimeFormat('es-ES', {
            timeZone: 'Europe/Madrid',
            minute: 'numeric'
        }).format(nowMadrid));

        console.log(`Madrid Time: ${madridHour}:${madridMinute}`);

        // Telegram: Envío en horas específicas configuradas
        const { data: tgConfig } = await supabase
            .from('app_config')
            .select('key, value')
            .in('key', ['telegram_summary_hours', 'telegram_summary_levels']);

        let targetHours = [9, 17]; // Por defecto 9 y 17
        let targetLevels = ['orange', 'red']; // Por defecto Naranja y Rojo

        if (tgConfig) {
            const hoursConf = tgConfig.find(c => c.key === 'telegram_summary_hours');
            if (hoursConf && hoursConf.value) {
                try { targetHours = JSON.parse(hoursConf.value); } catch(_e) {}
            }
            const levelsConf = tgConfig.find(c => c.key === 'telegram_summary_levels');
            if (levelsConf && levelsConf.value) {
                try { targetLevels = JSON.parse(levelsConf.value); } catch(_e) {}
            }
        }

        if (targetHours.includes(madridHour) && finalAlerts.length > 0) {
            const { data: configData, error: configError } = await supabase
                .from('app_config')
                .select('value')
                .eq('key', 'last_telegram_report_time')
                .single();

            let lastReportTimeMs = 0;
            if (!configError && configData && configData.value) {
                // Al ser JSONB en Supabase, extraemos el string y removemos comillas internas si fuesen devueltas
                const valStr = typeof configData.value === 'string' ? configData.value : String(configData.value);
                const cleanDateStr = valStr.replace(/^"(.*)"$/, '$1');

                const parsedDate = new Date(cleanDateStr);
                if (!isNaN(parsedDate.getTime())) {
                    lastReportTimeMs = parsedDate.getTime();
                }
            }

            const nowMs = nowMadrid.getTime();
            const oneHourMs = 60 * 60 * 1000; // 1 hora exacta en ms

            // Verificamos si pasó al menos 1 hora desde el último reporte o es la primera vez
            if (lastReportTimeMs === 0 || nowMs - lastReportTimeMs >= oneHourMs) {
                console.log(`Sending scheduled Telegram summary...`);
                await sendTelegramSummary(finalAlerts, env, targetLevels);

                // Redondear la hora de ejecución actual a los minutos en punto (ej. 16:04 -> 16:00)
                const roundedTime = new Date(nowMadrid);
                roundedTime.setUTCMinutes(0, 0, 0);

                await supabase
                    .from('app_config')
                    .upsert({
                        key: 'last_telegram_report_time',
                        // Para evitar conflictos con JSONB insertamos la fecha wrapped en JSON
                        value: JSON.stringify(roundedTime.toISOString()),
                        description: 'Hora del último reporte enviado a Telegram (UTC redondeado a la hora)'
                    }, { onConflict: 'key' });

                console.log(`Updated last_telegram_report_time to ${roundedTime.toISOString()}`);
            } else {
                console.log(`Telegram summary skipped: Less than 1 hour has passed since the last report.`);
            }
        }

        // Notifications: Every time a NEW alert is detected
        if (newAlerts.length > 0) {
            console.log(`Sending notifications for ${newAlerts.length} new alerts...`);
            await sendUserNotifications(newAlerts, env);
        }

        // Daily Summary: Una vez al día después de las 22:00 Madrid
        if (madridHour >= 22) {
            const todayStr = nowMadrid.toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' }); // YYYY-MM-DD

            const { data: configData } = await supabase
                .from('app_config')
                .select('value')
                .eq('key', 'last_daily_summary_date')
                .single();

            const lastDate = configData?.value ? (typeof configData.value === 'string' ? configData.value.replace(/^"(.*)"$/, '$1') : String(configData.value)) : '';

            if (lastDate !== todayStr) {
                console.log(`[Schedule] Sending daily summary report for ${todayStr}...`);
                // Solo marcamos como enviado si el envío tuvo éxito: si falla,
                // el contador de fallos avisa (Telegram/email) y el siguiente
                // cron vuelve a intentarlo (el flag no se escribe).
                let summaryOk = false;
                let summaryError = '';
                try {
                    const res = await sendDailySummary(env);
                    summaryOk = !!res?.success;
                    if (!summaryOk) summaryError = res?.message || 'sendDailySummary devolvió success=false';
                } catch (e) {
                    summaryError = e?.message || String(e);
                }

                await recordCronResult(supabase, env, {
                    scope: 'daily-summary',
                    counterKey: DAILY_SUMMARY_FAILS_KEY,
                    ok: summaryOk,
                    error: summaryOk ? undefined : summaryError,
                });

                if (summaryOk) {
                    await supabase
                        .from('app_config')
                        .upsert({
                            key: 'last_daily_summary_date',
                            value: JSON.stringify(todayStr),
                            description: 'Fecha del último resumen diario enviado (YYYY-MM-DD)'
                        }, { onConflict: 'key' });

                    console.log(`Updated last_daily_summary_date to ${todayStr}`);
                } else {
                    console.warn(`Daily summary for ${todayStr} FAILED — not marked as sent, will retry.`);
                }
            } else {
                console.log(`Daily summary for ${todayStr} already sent.`);
            }
        }
    } catch (err) {
        // Re-lanzamos para que el runner del cron registre el fallo, incremente
        // el contador y avise (Telegram/email) si se repite; el lock se libera igual.
        log.error('alerts', 'processing failed', { error: err?.message || String(err) });
        throw err;
    }
}
