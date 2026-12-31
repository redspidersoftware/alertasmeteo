/* ── Notificaciones a usuarios: Telegram, email agrupado y push ──────────
   Extraido de src/index.ts (antes: sendTelegramSummary +
   sendUserNotifications + helpers de filtrado por severidad).
   Ver ROADMAP «Mantenimiento y estructura».
   */

import { createClient } from '@supabase/supabase-js';
import { buildPushPayload } from '@block65/webcrypto-web-push';
import type { Env } from './env';
import type { AlertRow, NotificationLogRow, PushSubRow } from './types';
import { getActiveAlertsMapUrl } from './maps';
import { getMailTransport, buildUnsubscribeUrl, getGroupedAlertsHtml } from './emails';
import { appUrl } from './origins';
import { fmtMadridDateTime, fmtMadridLongDateTime } from './date';
import { errMsg } from './errors';
import {
    SEVERITY_COLOR, SEVERITY_ORDER_MAIN, SEVERITY_META, SEVERITY_RANK_LOWER,
    severityEs, severityEmoji, severityLabelEmoji, compareSeverityDesc,
} from './severity';

export async function sendTelegramSummary(alerts: AlertRow[], env: Env, targetLevels: string[] = ['orange', 'red']) {
    const severityMap = SEVERITY_COLOR;

    const filteredAlerts = alerts.filter(a => {
        const c = severityMap[a.severity || 'Moderate'] || 'yellow';
        return targetLevels.includes(c);
    });

    const total = filteredAlerts.length;
    if (total === 0) return;

    // Grouping logic: Severity -> Event -> List of areas
    const groups: Record<string, Record<string, AlertRow[]>> = {};

    filteredAlerts.forEach(alert => {
        const severity = alert.severity || 'Moderate';
        const event = alert.event || 'Aviso';

        if (!groups[severity]) groups[severity] = {};
        if (!groups[severity][event]) groups[severity][event] = [];

        groups[severity][event].push(alert);
    });

    // Define priority for sorting severities: Red, Orange, Yellow
    const severityOrder = SEVERITY_ORDER_MAIN;
    const severityMeta = SEVERITY_META;

    const sendMessage = async (text: string) => {
        if (!text.trim()) return;
        if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
            console.error("Missing Telegram secrets. Cannot send message.");
            return;
        }
        const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                chat_id: env.TELEGRAM_CHAT_ID,
                text: text,
                parse_mode: 'Markdown'
            })
        });
        if (!response.ok) {
            console.error(`Error sending Telegram message (${response.status}):`, await response.text());
        } else {
            console.log("Telegram message part sent.");
            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            await supabase.from('notification_logs').insert({
                type: 'telegram',
                recipient: env.TELEGRAM_CHAT_ID,
                alert_id: `scheduled-summary-${new Date().toISOString().split('T')[0]}`
            });
        }
    };

    let currentMessage = `⚠️ *AVISOS AEMET ACTIVOS* (${total} en total)\n\n`;
    const MAX_LENGTH = 4000; // Telegram message limit is 4096 characters

    for (const sev of severityOrder) {
        const sevGroups = groups[sev];
        if (!sevGroups) continue;
        const events = Object.keys(sevGroups).sort();

        for (const eventName of events) {
            const meta = severityMeta[sev] || { emoji: '⚪', label: sev };
            const sectionHeader = `${meta.emoji} *${eventName} (${meta.label})*:\n`;

            if (currentMessage.length + sectionHeader.length > MAX_LENGTH) {
                await sendMessage(currentMessage);
                currentMessage = sectionHeader;
            } else {
                currentMessage += sectionHeader;
            }

            for (const a of sevGroups[eventName] ?? []) {
                const dateStr = fmtMadridDateTime(a.expires);
                const line = `📍 ${a.area_desc} ⌚ Expira: ${dateStr}\n`;

                if (currentMessage.length + line.length > MAX_LENGTH) {
                    await sendMessage(currentMessage);
                    currentMessage = line;
                } else {
                    currentMessage += line;
                }
            }
            currentMessage += `\n`;
        }
    }

    if (currentMessage.trim()) {
        // Append a persuasive footer to the final message part
        const footer = `\n🔗 *Vincula tu perfil:* Para recibir avisos personalizados y la previsión diaria en tu móvil, escríbeme:\n\`/start tu_email@ejemplo.com\``;

        if (currentMessage.length + footer.length > MAX_LENGTH) {
            await sendMessage(currentMessage);
            await sendMessage(footer);
        } else {
            await sendMessage(currentMessage + footer);
        }
    }
}

function extractPhenomenon(event: string): string {
    const lower = (event || 'Aviso').toLowerCase();
    let clean = lower;
    if (clean.startsWith('aviso de ')) {
        clean = clean.substring(9);
    }
    const idx = clean.indexOf(' de nivel');
    if (idx !== -1) {
        clean = clean.substring(0, idx);
    }
    return clean.trim();
}

/** Comprueba si el evento encaja con alguna de las preferencias del usuario. */
export function matchesPreferredPhenomena(
    event: string,
    preferred: string[] | null | undefined,
): boolean {
    if (!preferred || preferred.length === 0) return true;
    const evt = event.toLowerCase();
    return preferred.some((p: string) => {
        const pref = p.toLowerCase().trim();
        // Compatibilidad con la opción antigua «visibilidad», renombrada a «nieblas».
        const alias = pref === 'visibilidad' ? 'nieblas' : pref;
        return evt.includes(pref) || pref.includes(evt) || evt.includes(alias);
    });
}

/** Agrupa avisos por fenómeno+zona y se queda con el de mayor gravedad. */
export function filterHighestSeverityAlerts(alerts: AlertRow[]): AlertRow[] {
    const priority = SEVERITY_RANK_LOWER;

    const grouped = new Map<string, AlertRow>();
    for (const alert of alerts) {
        const key = `${extractPhenomenon(alert.event)}-${alert.area_desc}`.toLowerCase();
        const severityKey = (alert.severity || 'Moderate').toLowerCase();
        const currentPriority = priority[severityKey] || 0;

        const existing = grouped.get(key);
        if (!existing) {
            grouped.set(key, alert);
        } else {
            const existingSeverityKey = (existing.severity || 'Moderate').toLowerCase();
            const existingPriority = priority[existingSeverityKey] || 0;
            if (currentPriority > existingPriority) {
                grouped.set(key, alert);
            }
        }
    }
    return Array.from(grouped.values());
}

export async function sendUserNotifications(rawAlerts: AlertRow[], env: Env) {
    const alerts = filterHighestSeverityAlerts(rawAlerts);
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

    // Send email via Gmail SMTP using nodemailer
    const sendEmail = async (to: string, subject: string, htmlBody: string): Promise<void> => {
        if (!env.GMAIL_USER || !env.GMAIL_PASS) {
            console.error('[Email] GMAIL_USER or GMAIL_PASS not configured, skipping email.');
            return;
        }
        const transporter = getMailTransport(env);
        await transporter.sendMail({
            from: `"MeteoAlerta" <${env.GMAIL_USER}>`,
            to,
            subject,
            html: htmlBody
        });
    };

    console.log(`[Notification] Processing ${alerts.length} new alerts for users.`);

    const severityToColor = SEVERITY_COLOR;

    const emailNotifications = new Map<string, { userId: string, alerts: AlertRow[] }>();
    const tgNotifications = new Map<string, { userId: string, chatId: string, alert: AlertRow }[]>();
    const pushNotifications = new Map<string, { userId: string, sub: PushSubRow, alert: AlertRow }[]>();

    // BATCH QUERIES TO AVOID TIMEOUTS
    const allAreaDescs = [...new Set(alerts.map(a => a.area_desc))];
    const { data: mappingsData } = await supabase
        .from('postal_code_mapping')
        .select('postal_code, aemet_zone_name')
        .in('aemet_zone_name', allAreaDescs);

    const areaToPostalCodes = new Map<string, string[]>();
    if (mappingsData) {
        for (const m of mappingsData) {
            if (!areaToPostalCodes.has(m.aemet_zone_name)) areaToPostalCodes.set(m.aemet_zone_name, []);
            areaToPostalCodes.get(m.aemet_zone_name)!.push(m.postal_code);
        }
    }

    const allPostalCodes = [...new Set(mappingsData?.map(m => m.postal_code) || [])];
    if (allPostalCodes.length === 0) return;

    const { data: matchedUsersData } = await supabase
        .from('users')
        .select('id, email, preferred_severities, preferred_event_types, phone, telegram_chat_id, postal_code')
        .in('postal_code', allPostalCodes);

    const matchedUsers = matchedUsersData || [];
    if (matchedUsers.length === 0) return;

    const userIds = matchedUsers.map(u => u.id);

    const { data: pushData } = await supabase
        .from('push_subscriptions')
        .select('user_id, endpoint, p256dh, auth')
        .in('user_id', userIds);
    const pushSubs = pushData || [];

    const allNotifKeys = alerts.map(a => `${a.event || 'Aviso'}-${a.severity || 'Moderate'}-${a.area_desc}`.replace(/\s+/g, '-').toLowerCase());
    
    // We fetch logs in chunks if necessary, but since userIds and allNotifKeys are usually small, it should be fine
    const { data: logsData } = await supabase
        .from('notification_logs')
        .select('type, recipient, alert_id, user_id')
        .in('user_id', userIds)
        .in('alert_id', allNotifKeys);
    
    const existingLogs = logsData || [];
    // For push: check by user_id (all subscriptions of a user share one log entry per alert)
    // For email/telegram: check by recipient (email address or chat_id)
    const hasLog = (type: string, recipient: string, alert_id: string, userId?: string) => {
        if (type === 'push' && userId) {
            return existingLogs.some(l => l.type === 'push' && l.user_id === userId && l.alert_id === alert_id);
        }
        return existingLogs.some(l => l.type === type && l.recipient === recipient && l.alert_id === alert_id);
    };

    for (const alert of alerts) {
        const postalCodes = areaToPostalCodes.get(alert.area_desc) || [];
        if (postalCodes.length === 0) continue;

        const usersForAlert = matchedUsers.filter(u => postalCodes.includes(u.postal_code));
        if (usersForAlert.length === 0) continue;

        const severity = alert.severity || 'Moderate';
        const event = alert.event || 'Aviso';
        const alertColor = severityToColor[severity] || 'yellow';
        const notifKey = `${event}-${severity}-${alert.area_desc}`.replace(/\s+/g, '-').toLowerCase();
        const alertWithKey = { ...alert, notifKey };

        for (const user of usersForAlert) {
            const matchesSeverity = user.preferred_severities.includes(alertColor);
            const matchesPhenomenon = matchesPreferredPhenomena(event, user.preferred_event_types);

            if (matchesSeverity && matchesPhenomenon) {
                // 1. Email matching
                if (hasLog('email', user.email, notifKey)) {
                    console.log(`[Notification] Email ya enviado a ${user.email} para ${notifKey}, omitiendo.`);
                } else {
                    if (!emailNotifications.has(user.email)) {
                        emailNotifications.set(user.email, { userId: user.id, alerts: [] });
                    }
                    emailNotifications.get(user.email)!.alerts.push(alertWithKey);
                }

                // 2. Telegram matching
                if (user.telegram_chat_id && env.TELEGRAM_BOT_TOKEN) {
                    if (hasLog('telegram', user.telegram_chat_id, notifKey)) {
                        console.log(`[Notification] Telegram ya enviado a ${user.telegram_chat_id} para ${notifKey}, omitiendo.`);
                    } else {
                        if (!tgNotifications.has(user.email)) {
                            tgNotifications.set(user.email, []);
                        }
                        tgNotifications.get(user.email)!.push({ userId: user.id, chatId: user.telegram_chat_id, alert: alertWithKey });
                    }
                }
            }

            // 3. Web Push matching - INDEPENDENT of severity (gravedad)
            if (matchesPhenomenon) {
                const userPushSubs = pushSubs.filter(s => s.user_id === user.id);
                if (userPushSubs.length > 0) {
                    // Check by user_id: if ANY log exists for this user+alert, skip all subs
                    if (hasLog('push', user.id, notifKey, user.id)) {
                        console.log(`[Notification] Push ya enviado al usuario ${user.email} para ${notifKey}, omitiendo todas sus suscripciones.`);
                    } else {
                        if (!pushNotifications.has(user.email)) {
                            pushNotifications.set(user.email, []);
                        }
                        for (const sub of userPushSubs) {
                            pushNotifications.get(user.email)!.push({ userId: user.id, sub, alert: alertWithKey });
                        }
                    }
                }
            }
        }
    }

    // Send Grouped Emails
    const logsToInsert: NotificationLogRow[] = [];

    for (const [email, { userId: emailUserId, alerts: rawUserAlerts }] of emailNotifications.entries()) {
        if (rawUserAlerts.length === 0) continue;
        const userAlerts = filterHighestSeverityAlerts(rawUserAlerts);
        if (userAlerts.length === 0) continue;
        
        const subject = `⚠️ AEMET: Tienes ${userAlerts.length} ${userAlerts.length === 1 ? 'nuevo aviso' : 'nuevos avisos'} en tu zona`;
        try {
            const unsubUrl = await buildUnsubscribeUrl(email, env);
            await sendEmail(email, subject, getGroupedAlertsHtml(userAlerts, unsubUrl));
            console.log(`[Notification] Grouped email sent to ${email} with ${userAlerts.length} alerts`);
            
            for (const alert of userAlerts) {
                logsToInsert.push({ type: 'email', recipient: email, alert_id: alert.notifKey, user_id: emailUserId });
            }
        } catch (mailErr) {
            console.error(`[Notification] Grouped email failed for ${email}:`, errMsg(mailErr));
        }
    }

    // Send Grouped Telegrams
    let mapUrl = '';
    if (tgNotifications.size > 0) {
        try {
            mapUrl = await getActiveAlertsMapUrl(env);
        } catch (e) {
            console.error("[Notification] Error generating map URL for Telegram:", errMsg(e));
        }
    }

    for (const [, userTgData] of tgNotifications.entries()) {
        if (userTgData.length === 0) continue;
        const firstTgEntry = userTgData[0];
        if (!firstTgEntry) continue;
        const chatId = firstTgEntry.chatId;

        // Utilizamos la funcion global de filtrado para mantener consistencia con email/push
        const rawAlerts = userTgData.map(d => d.alert);
        const tgAlerts = filterHighestSeverityAlerts(rawAlerts);
        // Volvemos a mapear al formato userTgData para guardar los logs
        const filteredTgData = userTgData.filter(d => tgAlerts.some(a => a.notifKey === d.alert.notifKey));

        if (tgAlerts.length === 0) continue;

        let tgText = `🚨 <b>TIENES ${tgAlerts.length} ${tgAlerts.length === 1 ? 'NUEVO AVISO' : 'NUEVOS AVISOS'} AEMET</b>\n`;
        
        tgAlerts.forEach((alert) => {
            const severity = alert.severity || 'Moderate';
            const event = alert.event || 'Aviso';
            const severityEsTg = severityEs(severity);
            const emoji = severityEmoji(severity);

            tgText += `\n${emoji} <b>NUEVA ALERTA: ${event}</b>\n` +
                `📍 <b>Zona:</b> ${alert.area_desc}\n` +
                `⚠️ <b>Nivel:</b> ${severityEsTg}\n` +
                `⌚ <b>Caduca:</b> ${fmtMadridLongDateTime(alert.expires ?? '')}\n` +
                `📢 <i>${alert.instruction || 'Siga las recomendaciones de las autoridades.'}</i>\n` +
                `----------------------------------------\n`;
        });

        tgText += `\n🌍 <a href="${appUrl(env)}/">Ver mapa interactivo en vivo</a>`;

        try {
            // Enviar el mapa de la península (como en el reporte diario)
            if (mapUrl) {
                const tgPhotoUrl = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendPhoto`;
                await fetch(tgPhotoUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ chat_id: chatId, photo: mapUrl, parse_mode: 'HTML' })
                });
            }

            const tgUrl = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;
            const tgResp = await fetch(tgUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ chat_id: chatId, text: tgText, parse_mode: 'HTML' })
            });
            if (tgResp.ok) {
                console.log(`[Notification] Grouped Telegram sent to ${chatId} with ${tgAlerts.length} alerts`);
                for (const tgItem of filteredTgData) {
                    logsToInsert.push({ type: 'telegram', recipient: chatId, alert_id: tgItem.alert.notifKey, user_id: tgItem.userId });
                }
            } else {
                console.error(`[Notification] Grouped Telegram error ${tgResp.status}`);
            }
        } catch (err) {
            console.error(`[Notification] Grouped Telegram exception: ${errMsg(err)}`);
        }
    }

    // Send Personalised Web Push Notifications (independent of severity, but matching postcode & event)
    if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) {
        const priorityMap = SEVERITY_RANK_LOWER;

        for (const [email, userPushes] of pushNotifications.entries()) {
            if (userPushes.length === 0) continue;

            // 1. Get unique alerts for this user (highest severity per phenomenon + zone)
            const seenAlertKeys = new Map<string, { alert: AlertRow; userId: string; priority: number }>();
            for (const item of userPushes) {
                const key = `${extractPhenomenon(item.alert.event)}-${item.alert.area_desc}`.toLowerCase();
                const severityKey = (item.alert.severity || 'Moderate').toLowerCase();
                const currentPriority = priorityMap[severityKey] || 0;
                const existing = seenAlertKeys.get(key);
                if (!existing || currentPriority > existing.priority) {
                    seenAlertKeys.set(key, { alert: item.alert, userId: item.userId, priority: currentPriority });
                }
            }
            const uniqueAlerts = Array.from(seenAlertKeys.values()).map(x => x.alert);
            const userId = Array.from(seenAlertKeys.values())[0]?.userId;
            if (uniqueAlerts.length === 0 || !userId) continue;

            // 2. Get ALL unique subscriptions for this user
            const uniqueSubsMap = new Map<string, PushSubRow>();
            for (const item of userPushes) {
                if (!uniqueSubsMap.has(item.sub.endpoint)) {
                    uniqueSubsMap.set(item.sub.endpoint, item.sub);
                }
            }
            const allSubs = Array.from(uniqueSubsMap.values());

            // 3. Build the push message (same payload for all subscriptions)
            const topAlert = [...uniqueAlerts].sort(compareSeverityDesc)[0];
            if (!topAlert) continue;
            const label = severityLabelEmoji(topAlert.severity, 'Aviso meteorológico ⚠️');
            const title = uniqueAlerts.length === 1
                ? `Aviso AEMET — ${label}`
                : `${uniqueAlerts.length} nuevos avisos AEMET`;
            const body = uniqueAlerts.length === 1
                ? `${topAlert.event} en ${topAlert.area_desc}.`
                : `${topAlert.event} y ${uniqueAlerts.length - 1} más. Pulsa para ver el mapa.`;
            const pushMessage = {
                title,
                body,
                icon: '/icons/icon-192x192.png',
                badge: '/icons/icon-72x72.png',
                tag: 'aemet-alert',
                renotify: true,
                data: { url: uniqueAlerts.length === 1 ? `/?alert=${topAlert.aemet_id}` : '/?tab=alertas' }
            };

            // 4. Send to EACH unique subscription
            for (const sub of allSubs) {
                try {
                    const pushSubscription = {
                        endpoint: sub.endpoint,
                        keys: { p256dh: sub.p256dh, auth: sub.auth },
                        expirationTime: null,
                    };
                    const { headers: pushHeaders, method: pushMethod, body: pushBody } = await buildPushPayload(
                        pushMessage,
                        pushSubscription,
                        {
                            subject: 'mailto:' + env.GMAIL_USER,
                            publicKey: env.VAPID_PUBLIC_KEY,
                            privateKey: env.VAPID_PRIVATE_KEY
                        }
                    );
                    const res = await fetch(sub.endpoint, { method: pushMethod, headers: pushHeaders, body: pushBody });
                    if (res.ok) {
                        console.log(`[Notification] Push sent to user ${email} via ${sub.endpoint.substring(0, 40)}...`);
                        for (const alert of uniqueAlerts) {
                            // Store recipient=userId so the DB unique constraint (user_id,type,alert_id) deduplicates correctly
                            logsToInsert.push({ type: 'push', recipient: userId, alert_id: alert.notifKey, user_id: userId });
                        }
                    } else if (res.status === 410 || res.status === 404) {
                        await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
                        console.log(`[Notification] Expired push subscription removed for user ${email}: ${sub.endpoint.substring(0, 40)}`);
                    } else {
                        console.error(`[Notification] Push failed for user ${email} (${res.status}): ${sub.endpoint.substring(0, 40)}`);
                    }
                } catch (pushErr) {
                    console.error(`[Notification] Push exception for user ${email} (${sub.endpoint.substring(0, 40)}):`, errMsg(pushErr));
                }
            }
        }
    }

    // Batch insert all notification logs in one subrequest (deduplicating in JS first)
    if (logsToInsert.length > 0) {
        const uniqueLogs: NotificationLogRow[] = [];
        const seenLogKeys = new Set<string>();
        for (const log of logsToInsert) {
            const key = `${log.user_id}-${log.type}-${log.alert_id}`;
            if (!seenLogKeys.has(key)) {
                seenLogKeys.add(key);
                uniqueLogs.push(log);
            }
        }
        const { error: logErr } = await supabase
            .from('notification_logs')
            .insert(uniqueLogs);
        if (logErr) console.error('[Notification] Failed to batch insert logs:', logErr.message);
        else console.log(`[Notification] Batch inserted ${uniqueLogs.length} unique notification logs.`);
    }
}
