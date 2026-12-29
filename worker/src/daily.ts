import type { Env } from './env';
import { createClient } from '@supabase/supabase-js';
import { extractFenomenosSignificativos, sendTelegramPhoto } from './senders';
import { fetchAemetFullPrediction, getActiveAlertsMapUrl } from './maps';
import { maPage, MA_FONT, maEscape, getMailTransport, maPill, maButton } from './emails';

export async function sendDailyForecastsToAll(env: Env, channel: string = 'all'): Promise<{ success: boolean, message?: string, count?: number }> {
    console.log(`[DailyAutomation] Starting daily forecast distribution (Channel: ${channel})...`);
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

    try {
        // Fetch all users to avoid type mismatch issues in the query (string "true" vs boolean true)
        const { data: allUsers, error } = await supabase
            .from('users')
            .select('id, phone, daily_forecast, email, telegram_chat_id')
            .limit(1000);

        if (error) throw new Error(`Database error fetching users: ${error.message}`);

        console.log(`[DailyAutomation] DB returned ${allUsers?.length || 0} total rows from 'users' table.`);

        // Filter users who have daily_forecast truthy (handles boolean true, string "true", number 1, etc.)
        // But explicitly EXCLUDES null, undefined, false, or the string "false"
        const users = (allUsers || []).filter(u => {
            const val = u.daily_forecast;
            const isSubscribed = val && String(val).toLowerCase() !== 'false';
            if (isSubscribed) {
                console.log(`[DailyAutomation] User ${u.email} is SUBSCRIBED (value: ${JSON.stringify(val)})`);
            }
            return isSubscribed;
        });

        if (!users || users.length === 0) {
            console.log("[DailyAutomation] No active subscribers found after filtering.");
            return { success: true, count: 0 };
        }

        console.log(`[DailyAutomation] Found ${users.length} subscribers in total.`);

        const fullPrediction = await fetchAemetFullPrediction(env);
        const mapUrl = await getActiveAlertsMapUrl(env);
        const fenomenos = extractFenomenosSignificativos(fullPrediction);
        const dateStr = new Date().toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });

        const caption = `☀️ *PREVISIÓN DIARIA AEMET (${dateStr})*\n\n` +
            `🔹 *Fenómenos Significativos:*\n${fenomenos}\n\n` +
            `🌍 Gestiona tu suscripción: alertasmeteo.vercel.app`;
        const finalCaption = caption.length > 1000 ? caption.substring(0, 997) + "..." : caption;

        let sentCount = 0;
        for (const user of users) {
            let sentToAnyChannel = false;

            // --- WhatsApp Dispatch (OFF) ---
            /*
            if (user.phone && (channel === 'all' || channel === 'whatsapp')) {
                console.log(`[DailyAutomation] Processing user WA: ${u.email} (${u.phone})`);
                const result = await sendWhatsAppFile(u.phone, mapUrl, "prevision.png", finalCaption, env);
                if (result.success) {
                    sentToAnyChannel = true;
                    console.log(`[DailyAutomation] ✅ WA Sent successfully to ${u.phone}`);
                } else {
                    console.warn(`[DailyAutomation] ❌ WA Failed for ${u.phone}: ${result.message}`);
                }
            }
            */

            // --- Telegram Dispatch ---
            if (user.telegram_chat_id && env.TELEGRAM_BOT_TOKEN && (channel === 'all' || channel === 'telegram')) {
                console.log(`[DailyAutomation] Processing user TG: ${user.email} (${user.telegram_chat_id})`);
                const result = await sendTelegramPhoto(user.telegram_chat_id, mapUrl, finalCaption, env);
                if (result.success) {
                    sentToAnyChannel = true;
                    console.log(`[DailyAutomation] ✅ TG Sent successfully to ${user.telegram_chat_id}`);
                    await supabase.from('notification_logs').insert({
                        type: 'telegram',
                        recipient: user.telegram_chat_id,
                        alert_id: `daily-forecast-${dateStr.replace(/\//g, '-')}`,
                        user_id: user.id
                    });
                } else {
                    console.warn(`[DailyAutomation] ❌ TG Failed for ${user.telegram_chat_id}: ${result.message}`);
                }
            }

            if (!user.phone && !user.telegram_chat_id) {
                console.log(`[DailyAutomation] ⚠️ User ${user.email} has no phone number or telegram chat ID.`);
            } else if (sentToAnyChannel) {
                sentCount++;
            }
        }

        console.log(`[DailyAutomation] Finished distribution. Total sent: ${sentCount}/${users.length}`);
        return { success: true, count: sentCount };

    } catch (err) {
        const msg = err.message || String(err);
        console.error("[DailyAutomation] FATAL Error in batch processing:", msg);
        return { success: false, message: msg };
    }
}

/**
 * Legacy sender for Evolution API (v1 or v2)
 */
export async function sendWhatsAppMessageLegacy(phone: string, text: string, env: Env): Promise<{ success: boolean, message: string }> {
    const serverUrl = env.WHATSAPP_SERVER_URL?.trim();
    const apiKey = env.WHATSAPP_API_KEY?.trim();

    if (!serverUrl || !apiKey) {
        return { success: false, message: "Missing WhatsApp configuration (both Green API and Legacy)." };
    }

    // Validar formato español: 34 seguido de 9 dígitos comenzando por 6, 7, 8 o 9
    let phoneClean = phone.replace(/\s/g, '');
    if (!phoneClean.startsWith('34') && phoneClean.length === 9) {
        phoneClean = '34' + phoneClean;
    }

    try {
        const keyRedacted = `${apiKey.substring(0, 4)}...${apiKey.substring(apiKey.length - 4)}`;
        console.log(`[WhatsApp-Legacy] Sending to ${serverUrl} with Key: ${keyRedacted}`);

        let fetchUrl = serverUrl;
        const ipMatch = fetchUrl.match(/^(https?:\/\/)(\d+\.\d+\.\d+\.\d+)(:\d+)?(.*)$/);
        if (ipMatch) {
            fetchUrl = `${ipMatch[1]}${ipMatch[2]}.nip.io${ipMatch[3] || ''}${ipMatch[4] || ''}`;
        }

        const resp = await fetch(fetchUrl, {
            method: 'POST',
            headers: {
                'accept': 'application/json',
                'Content-Type': 'application/json',
                'apikey': apiKey
            },
            body: JSON.stringify({
                number: phoneClean,
                text: text
            })
        });

        if (resp.ok) {
            return { success: true, message: "WhatsApp sent (legacy)." };
        } else {
            return { success: false, message: `Legacy server returned ${resp.status}` };
        }
    } catch (waErr) {
        return { success: false, message: `Legacy fetch error: ${waErr.message}` };
    }
}

export async function sendDailySummary(env: Env): Promise<{ success: boolean, message: string }> {
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

    // 1. Get stats for "today" in Madrid (midnight to 23:59:59)
    const now = new Date();
    const madridDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(now); // YYYY-MM-DD

    // Helper to calculate timezone offset at a specific instant
    const getMadridOffsetMs = (date: Date): number => {
        const parts = new Intl.DateTimeFormat('en-US', {
            timeZone: 'Europe/Madrid',
            year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', second: '2-digit',
            hour12: false
        }).formatToParts(date);
        
        const getVal = (type: Intl.DateTimeFormatPartTypes) => parts.find(p => p.type === type)!.value;
        const localAsUtc = new Date(`${getVal('year')}-${getVal('month')}-${getVal('day')}T${getVal('hour')}:${getVal('minute')}:${getVal('second')}Z`);
        return localAsUtc.getTime() - date.getTime();
    };

    const guessStart = new Date(`${madridDate}T00:00:00Z`);
    const startOfDay = new Date(guessStart.getTime() - getMadridOffsetMs(guessStart)).toISOString();

    const guessEnd = new Date(`${madridDate}T23:59:59Z`);
    const endOfDay = new Date(guessEnd.getTime() - getMadridOffsetMs(guessEnd)).toISOString();

    // Notification counts
    const { data: logs, error: logError } = await supabase
        .from('notification_logs')
        .select('type')
        .gte('created_at', startOfDay)
        .lte('created_at', endOfDay);

    if (logError) return { success: false, message: `Error fetching logs: ${logError.message}` };

    const emailCount = logs.filter(l => l.type === 'email').length;
    const telegramCount = logs.filter(l => l.type === 'telegram').length;

    // New users
    const { data: newUsers, error: userError } = await supabase
        .from('users')
        .select('email, created_at')
        .gte('created_at', startOfDay)
        .lte('created_at', endOfDay);

    if (userError) return { success: false, message: `Error fetching users: ${userError.message}` };

    // Format Report
    const userDetails = newUsers.length > 0
        ? newUsers.map(u => `- ${u.email} (${new Date(u.created_at).toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid' })})`).join('\n')
        : "No hubo nuevas altas hoy.";

    const reportHtml = maPage(`Informe Diario ${madridDate}`, `
        <h1 class="ma-h1" style="margin:0 0 8px;font-size:24px;font-weight:700;color:#1e293b;letter-spacing:-0.5px;line-height:1.3;">📊 Informe Diario de Actividad</h1>
        <p style="margin:0 0 20px;font-size:15px;color:#1e293b;line-height:1.65;">Resumen del día <strong>${madridDate}</strong>:</p>

        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px;">
            <tr>
                <td width="50%" style="padding:0 6px 0 0;vertical-align:top;">
                    <div style="background:#eff6ff;border:1px solid #dbeafe;border-radius:12px;padding:16px;text-align:center;">
                        <div style="font-size:26px;line-height:1.2;">✉️</div>
                        <div style="font-size:22px;font-weight:700;color:#003f87;margin-top:4px;">${emailCount}</div>
                        <div style="font-size:12.5px;font-weight:600;color:#64748b;">Emails</div>
                    </div>
                </td>
                <td width="50%" style="padding:0 0 0 6px;vertical-align:top;">
                    <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:16px;text-align:center;">
                        <div style="font-size:26px;line-height:1.2;">📢</div>
                        <div style="font-size:22px;font-weight:700;color:#003f87;margin-top:4px;">${telegramCount}</div>
                        <div style="font-size:12.5px;font-weight:600;color:#64748b;">Telegram</div>
                    </div>
                </td>
            </tr>
        </table>

        <h2 style="margin:0 0 10px;font-size:16px;font-weight:700;color:#1e293b;border-bottom:1px solid #e2e8f0;padding-bottom:8px;">👤 Nuevas Altas (${newUsers.length})</h2>
        <pre style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px 16px;white-space:pre-wrap;font-size:13.5px;color:#334155;line-height:1.6;margin:0;font-family:${MA_FONT};">${maEscape(userDetails)}</pre>

        <p style="color:#94a3b8;font-size:12.5px;margin:22px 0 0;">Generado automáticamente por MeteoAlerta Service.</p>
    `, { appUrl: 'https://alertasmeteo.vercel.app' })

    // Send Email
    const transporter = getMailTransport(env);

    try {
        const textBody = `📊 Alertas Meteo: Resumen Diario ${madridDate}\n\nEl resumen diario de estadísticas está listo. Por favor, abre este correo en un cliente compatible con HTML para ver el informe detallado de las alertas.`;
        await transporter.sendMail({
            from: `"MeteoAlerta" <${env.GMAIL_USER}>`,
            to: "ochentainueve@gmail.com",
            subject: `📊 Alertas Meteo: Resumen Diario ${madridDate}`,
            html: reportHtml,
            text: textBody
        });
        return { success: true, message: "Summary sent." };
    } catch (err) {
        return { success: false, message: `SMTP error: ${err.message}` };
    }
}


export async function sendTestMapEmail(testEmail: string, origin: string, env: Env): Promise<{ success: boolean, message: string }> {
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

    // Fetch currently active alerts
    const now = new Date().toISOString();
    const { data: alerts, error } = await supabase
        .from('weather_alerts')
        .select('severity, area_desc, expires, raw_json')
        .gt('expires', now);

    if (error) return { success: false, message: `DB error: ${error.message}` };

    // Use the proxy endpoint to avoid email client URL length limits
    const mapUrl = `${origin}/map-image.png?v=${Date.now()}`;

    console.log(`Using Proxy Map URL: ${mapUrl}`);

    const reportHtml = maPage('Mapa de Alertas AEMET', `
        <h1 class="ma-h1" style="margin:0 0 8px;font-size:24px;font-weight:700;color:#1e293b;letter-spacing:-0.5px;line-height:1.3;">🗺️ Mapa de Alertas AEMET</h1>
        <p style="margin:0 0 16px;font-size:15px;color:#1e293b;line-height:1.65;">Hay <strong>${alerts?.length || 0}</strong> alertas activas en este momento.</p>

        <div style="text-align:center;margin:0 0 18px;">
            <img src="${mapUrl}&v=${Date.now()}" alt="Mapa de Alertas España" style="max-width:100%;border-radius:12px;border:1px solid #e2e8f0;" />
        </div>

        <div style="margin:0 0 4px;">
            ${maPill('🔴 Rojo (Extremo)', '#fee2e2', '#b91c1c')}
            ${maPill('🟠 Naranja (Importante)', '#ffedd5', '#c2410c')}
            ${maPill('🟡 Amarillo (Moderado)', '#fef9c3', '#a16207')}
        </div>

        ${maButton('https://alertasmeteo.vercel.app/', 'Ver mapa interactivo en vivo')}

        <p style="color:#94a3b8;font-size:12.5px;margin:16px 0 0;line-height:1.6;">Nota: las ubicaciones en el mapa son representaciones aproximadas por provincia o comunidad autónoma de la alerta original.</p>
    `, { appUrl: 'https://alertasmeteo.vercel.app' })

    const transporter = getMailTransport(env);

    try {
        const textBody = `🗺️ Test: Mapa de Alertas AEMET\n\nEl mapa de alertas se ha generado correctamente. Por favor, abre este correo en un cliente compatible con HTML para ver el mapa de alertas.\n\nEnlace al mapa: https://alertasmeteo.vercel.app/`;
        await transporter.sendMail({
            from: `"MeteoAlerta" <${env.GMAIL_USER}>`,
            to: testEmail,
            subject: `🗺️ Test: Mapa de Alertas AEMET`,
            html: reportHtml,
            text: textBody
        });
        return { success: true, message: "Map email sent." };
    } catch (err) {
        return { success: false, message: `SMTP error: ${err.message}` };
    }
}
