import type { Env } from './env';
import { createClient } from '@supabase/supabase-js';
import { fetchAemetFullPrediction, getActiveAlertsMapUrl } from './maps';
import { getMailTransport, getGroupedAlertsHtml } from './emails';
import { sendWhatsAppMessageLegacy } from './daily';
import { severityEmoji } from './severity';
import { fmtMadridDate, fmtMadridLongDateTime } from './date';
import { errMsg } from './errors';
import { appUrl, appDisplayUrl } from './origins';

export async function sendTestEmail(alertId: string, testEmail: string, env: Env): Promise<{ success: boolean, message: string }> {
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

    // Try searching by aemet_id first, then by id (UUID)
    let { data: alert, error } = await supabase.from('weather_alerts').select('*').eq('aemet_id', alertId).single();
    if (error || !alert) {
        const { data: data2, error: error2 } = await supabase.from('weather_alerts').select('*').eq('id', alertId).single();
        alert = data2;
        error = error2;
    }

    if (error || !alert) {
        return { success: false, message: `Alert ${alertId} not found in database.` };
    }

    const transporter = getMailTransport(env);

    const severity = alert.severity || 'Moderate';
    const event = alert.event || 'Aviso';

    try {
        const textBody = `[TEST] ⚠️ Alertas AEMET\n\nSe ha recibido una alerta de prueba: ${event} (${severity}) en ${alert.area_desc || 'tu zona'}.\n\nPara ver más detalles, accede a la web: ${appUrl(env)}/`;
        await transporter.sendMail({
            from: `"MeteoAlerta" <${env.GMAIL_USER}>`,
            to: testEmail,
            subject: `[TEST] ⚠️ AEMET: ${event} (${severity})`,
            html: getGroupedAlertsHtml([alert]),
            text: textBody
        });
        return { success: true, message: "Email sent." };
    } catch (mailErr) {
        return { success: false, message: `Email failed: ${errMsg(mailErr)} ` };
    }
}

export async function sendTestWhatsApp(alertId: string, phone: string, env: Env): Promise<{ success: boolean, message: string }> {
    if (!env.GREEN_API_ID_INSTANCE && (!env.WHATSAPP_SERVER_URL || !env.WHATSAPP_API_KEY)) {
        return { success: false, message: "Missing WhatsApp configuration in environment (Green API or Legacy)." };
    }

    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

    // Try searching by aemet_id first, then by id (UUID)
    let { data: alert, error } = await supabase.from('weather_alerts').select('*').eq('aemet_id', alertId).single();
    if (error || !alert) {
        const { data: data2, error: error2 } = await supabase.from('weather_alerts').select('*').eq('id', alertId).single();
        alert = data2;
        error = error2;
    }

    if (error || !alert) {
        return { success: false, message: `Alert ${alertId} not found in database.` };
    }

    const severity = alert.severity || 'Moderate';
    const event = alert.event || 'Aviso';
    const emoji = severityEmoji(severity);

    // Asegurar formato 34...
    let phoneClean = phone.replace(/\s/g, '');
    if (!phoneClean.startsWith('34')) {
        phoneClean = '34' + phoneClean;
    }

    const waText = `🧪 * TEST ALERTA AEMET: ${event}*\n\n` +
        `📍 * Zona:* ${alert.area_desc} \n` +
        `⚠️ * Nivel:* ${severity} ${emoji} \n` +
        `⌚ * Caduca:* ${fmtMadridLongDateTime(alert.expires ?? '')} \n\n` +
        `📝 * Descripción:* ${alert.description || 'Sin descripción.'} \n\n` +
        `📢 * Instrucciones:* ${alert.instruction || 'Siga las recomendaciones de las autoridades.'} `;

    return await sendWhatsAppMessage(phone, waText, env);
}

export async function sendWhatsAppMessage(phone: string, text: string, env: Env): Promise<{ success: boolean, message: string }> {
    const idInstance = env.GREEN_API_ID_INSTANCE?.trim();
    const apiToken = env.GREEN_API_TOKEN_INSTANCE?.trim();

    // Fallback to legacy Evolution API if Green API is not configured
    if (!idInstance || !apiToken) {
        return await sendWhatsAppMessageLegacy(phone, text, env);
    }

    // Validar formato: debe ser internacional (sin el +)
    let phoneClean = phone.replace(/\D/g, ''); // Solo números
    if (phoneClean.length === 9) {
        phoneClean = '34' + phoneClean; // Asumir España si son 9 dígitos
    }

    try {
        const url = `https://api.green-api.com/waInstance${idInstance}/sendMessage/${apiToken}`;

        const resp = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                chatId: `${phoneClean}@c.us`,
                message: text
            })
        });

        if (resp.ok) {
            const data = await resp.json() as { idMessage?: string };
            return { success: true, message: `WhatsApp sent (ID: ${data.idMessage})` };
        } else {
            const errorText = await resp.text();
            console.error(`[WhatsApp] Green API Error ${resp.status}: ${errorText}`);
            return { success: false, message: `Green API returned ${resp.status}: ${errorText}` };
        }
    } catch (waErr) {
        console.error(`[WhatsApp] Exception: ${errMsg(waErr)}`);
        return { success: false, message: `Green API fetch error: ${errMsg(waErr)}` };
    }
}

export async function sendWhatsAppFile(phone: string, urlFile: string, fileName: string, caption: string, env: Env): Promise<{ success: boolean, message: string }> {
    const idInstance = env.GREEN_API_ID_INSTANCE?.trim();
    const apiToken = env.GREEN_API_TOKEN_INSTANCE?.trim();

    if (!idInstance || !apiToken) {
        return { success: false, message: "Green API not configured for files." };
    }

    let phoneClean = phone.replace(/\D/g, '');
    if (phoneClean.length === 9) phoneClean = '34' + phoneClean;

    try {
        const url = `https://api.green-api.com/waInstance${idInstance}/sendFileByUrl/${apiToken}`;
        const resp = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                chatId: `${phoneClean}@c.us`,
                urlFile: urlFile,
                fileName: fileName,
                caption: caption
            })
        });

        if (resp.ok) {
            const data = await resp.json() as { idMessage?: string };
            return { success: true, message: `WhatsApp file sent (ID: ${data.idMessage})` };
        } else {
            const errorText = await resp.text();
            console.error(`[WhatsApp] Green API File Error ${resp.status}: ${errorText}`);
            return { success: false, message: `Green API returned ${resp.status}: ${errorText}` };
        }
    } catch (err) {
        console.error(`[WhatsApp] Exception: ${errMsg(err)}`);
        return { success: false, message: `Green API fetch error: ${errMsg(err)}` };
    }
}

export async function sendTelegramPhoto(chatId: string, photoUrl: string, caption: string, env: Env): Promise<{ success: boolean, message: string }> {
    if (!env.TELEGRAM_BOT_TOKEN) {
        return { success: false, message: "Missing Telegram bot token." };
    }

    try {
        const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendPhoto`;
        const resp = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                chat_id: chatId,
                photo: photoUrl,
                caption: caption,
                parse_mode: 'Markdown'
            })
        });

        if (resp.ok) {
            return { success: true, message: `Telegram photo sent successfully` };
        } else {
            const errorText = await resp.text();
            console.error(`[Telegram] API Error ${resp.status}: ${errorText}`);
            return { success: false, message: `Telegram returned ${resp.status}: ${errorText}` };
        }
    } catch (err) {
        console.error(`[Telegram] Exception: ${errMsg(err)}`);
        return { success: false, message: `Telegram fetch error: ${errMsg(err)}` };
    }
}

export async function sendTelegramMessage(chatId: string, text: string, env: Env, parseMode: string = 'Markdown'): Promise<{ success: boolean, message: string }> {
    if (!env.TELEGRAM_BOT_TOKEN) return { success: false, message: "Missing token" };
    try {
        const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;
        const resp = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            // parseMode '' → sin parse_mode: para textos con caracteres Markdown arbitrarios (errores, logs)
            body: JSON.stringify({ chat_id: chatId, text: text, ...(parseMode ? { parse_mode: parseMode } : {}) })
        });
        return resp.ok ? { success: true, message: "Sent" } : { success: false, message: "Error" };
    } catch (e) {
        return { success: false, message: errMsg(e) };
    }
}

export async function sendIntegratedWhatsAppPrediction(phone: string, env: Env): Promise<{ success: boolean, message: string }> {
    try {
        const fullPrediction = await fetchAemetFullPrediction(env);
        const mapUrl = await getActiveAlertsMapUrl(env);
        const fenomenos = extractFenomenosSignificativos(fullPrediction);

        const dateStr = fmtMadridDate(new Date());
        const caption = `☀️ *PREDICCIÓN NACIONAL AEMET (${dateStr})*\n\n` +
            `🔹 *Fenómenos Significativos:*\n${fenomenos}\n\n` +
            `🌍 Alertas en tiempo real: ${appDisplayUrl(env)}`;

        const finalCaption = caption.length > 1000 ? caption.substring(0, 997) + "..." : caption;
        return await sendWhatsAppFile(phone, mapUrl, "mapa_alertas.png", finalCaption, env);
    } catch (err) {
        return { success: false, message: `Error integrated test: ${errMsg(err)}` };
    }
}

export function extractFenomenosSignificativos(fullText: string): string {
    // Normalizar texto para quitar acentos y facilitar la búsqueda
    const normalized = fullText.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const aStartMatch = normalized.match(/A\.- FENOMENOS SIGNIFICATIVOS/i);
    if (aStartMatch && aStartMatch.index !== undefined) {
        const relevantPart = fullText.slice(aStartMatch.index);
        const bPartSplit = relevantPart.split(/B\.- PREDICCI/i);
        return (bPartSplit[0] ?? relevantPart).replace(/^A\.- FENÓMENOS SIGNIFICATIVOS\s*/i, '').replace(/^A\.- FENOMENOS SIGNIFICATIVOS\s*/i, '').trim().replace(/\s+/g, ' ');
    }
    return "No se encontraron fenómenos significativos específicos hoy.";
}
