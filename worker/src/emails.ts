/* ── Correo electrónico ───────────────────────────────────────────────────
   Transportador SMTP único para todo el Worker: antes cada envío creaba su
   propio `nodemailer.createTransport` (5 duplicados + 1 equivalente con
   host/puerto a mano). Ver ROADMAP «Mantenimiento y estructura». */

import * as nodemailer from 'nodemailer';
import type { Env } from './env';
import type { AlertRow } from './types';
import { SEVERITY_PILL_COLORS, severityEs } from './severity';
import { fmtMadridLongDateTime } from './date';
import { appUrl as resolveAppUrl, DEFAULT_APP_URL } from './origins';

/** Transportador Gmail reutilizable (equivalente a host smtp.gmail.com:465),
    con timeouts para no colgar si SMTP no responde. */
export function getMailTransport(env: Env) {
    return nodemailer.createTransport({
        service: 'gmail',
        auth: { user: env.GMAIL_USER, pass: env.GMAIL_PASS },
        connectionTimeout: 15000,
        socketTimeout: 15000,
    });
}

/* ── Link de baja con token firmado ───────────────────────────────────────
   Formato: `<hex>.<exp>` donde `hex = HMAC-SHA256(UNSUBSCRIBE_SECRET,
   "<email>|<exp>")` y `exp` es un timestamp UNIX en segundos. Lo verifica la
   Edge Function `direct-unsubscribe`; así los enlaces de los correos caducan
   (antes eran válidos para siempre y sin firmar). */

const UNSUB_TTL_SECONDS = 90 * 24 * 60 * 60; // 90 días de validez

async function hmacHex(secret: string, message: string): Promise<string> {
    const key = await crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode(secret),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign'],
    );
    const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
    return Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, '0')).join('');
}

/** URL de `/unsubscribe` con token firmado y caducidad. Si falta el secret
    se devuelve sin token (la página mostrará el formulario con contraseña). */
export async function buildUnsubscribeUrl(email: string, env: Env): Promise<string> {
    const base = `${resolveAppUrl(env)}/unsubscribe?email=${encodeURIComponent(email)}`;
    if (!env.UNSUBSCRIBE_SECRET) return base;
    const exp = Math.floor(Date.now() / 1000) + UNSUB_TTL_SECONDS;
    const sig = await hmacHex(env.UNSUBSCRIBE_SECRET, `${email.toLowerCase().trim()}|${exp}`);
    return `${base}&token=${sig}.${exp}`;
}

/* ── Plantillas de correo con la identidad de MeteoAlerta ───────────
   Estilos críticos en línea (Gmail/Outlook ignoran gran parte de
   <style>); el <style> sólo aporta los media queries de móvil. */

export const MA_FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"

export function maEscape(v: unknown): string {
    return String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
}

export function maPill(text: string, bg: string, fg: string): string {
    return `<span style="display:inline-block;background:${bg};color:${fg};font-size:12.5px;font-weight:600;padding:5px 12px;border-radius:999px;margin:0 6px 6px 0;line-height:1.4;">${maEscape(text)}</span>`
}

export function maSeverityPill(severityEs: string): string {
    const [bg, fg] = SEVERITY_PILL_COLORS[severityEs] || ['#e2e8f0', '#334155']
    return maPill(`Nivel ${severityEs}`, bg, fg)
}

export function maButton(href: string, label: string): string {
    return `
        <table role="presentation" cellpadding="0" cellspacing="0" class="ma-btn" style="margin:24px 0 8px;">
            <tr>
                <td style="background:#2563eb;border-radius:10px;">
                    <a href="${href}" style="display:inline-block;background:#2563eb;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;padding:13px 28px;border-radius:10px;">${maEscape(label)}</a>
                </td>
            </tr>
        </table>`
}

export function maPage(title: string, content: string, opts: { appUrl?: string | undefined; unsubscribe?: string | undefined } = {}): string {
    const appUrl = opts.appUrl || DEFAULT_APP_URL
    const unsub = opts.unsubscribe ? `
            <p style="margin:14px 0 0;font-size:12.5px;color:#64748b;line-height:1.6;">
                ¿Ya no deseas recibir estos correos?
                <a href="${opts.unsubscribe}" style="color:#dc2626;font-weight:600;text-decoration:underline;">Darse de baja</a>
            </p>` : ''
    return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${maEscape(title)}</title>
<style>
    @media (max-width:480px){
        .ma-pad{padding:22px 18px !important}
        .ma-head{padding:22px 18px !important}
        .ma-foot{padding:18px 14px !important}
        .ma-btn a{display:block !important;width:100% !important;box-sizing:border-box;text-align:center}
        .ma-h1{font-size:21px !important}
    }
</style>
</head>
<body style="margin:0;padding:0;background:#eef2f7;font-family:${MA_FONT};-webkit-text-size-adjust:100%;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f7;">
<tr><td align="center" style="padding:28px 12px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;box-shadow:0 4px 16px rgba(15,23,42,0.06);">
        <tr><td class="ma-head" style="background:linear-gradient(135deg,#003f87 0%,#2563eb 100%);padding:26px 32px;">
            <span style="font-size:24px;line-height:1;">⛅</span><span style="color:#ffffff;font-size:21px;font-weight:700;letter-spacing:-0.4px;vertical-align:middle;">&nbsp;MeteoAlerta</span>
            <div style="color:#bfdbfe;font-size:12.5px;margin-top:6px;">Alertas meteorológicas en tiempo real</div>
        </td></tr>
        <tr><td class="ma-pad" style="padding:28px 32px;">
            ${content}
        </td></tr>
        <tr><td class="ma-foot" style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:20px 32px;text-align:center;">
            <p style="margin:0;font-size:13px;color:#64748b;line-height:1.7;">
                <strong style="color:#003f87;">MeteoAlerta</strong> · Avisos y prevención meteorológica<br>
                <a href="${appUrl}" style="color:#2563eb;text-decoration:none;">${appUrl.replace(/^https?:\/\//, '')}</a>
            </p>
            ${unsub}
            <p style="margin:12px 0 0;font-size:11px;color:#94a3b8;">© ${new Date().getFullYear()} MeteoAlerta. Este es un mensaje automático.</p>
        </td></tr>
    </table>
</td></tr>
</table>
</body>
</html>`
}

export function getGroupedAlertsHtml(alerts: AlertRow[], unsubscribeUrl?: string): string {
    const alertBlocks = alerts.map(alert => {
        const sevEs = severityEs(alert.severity);
        const event = alert.event || 'Aviso';

        return `
            <div style="border:1px solid #e2e8f0;background:#f8fafc;border-radius:12px;padding:18px 20px;margin:0 0 16px;">
                <div style="margin-bottom:10px;">
                    ${maSeverityPill(sevEs)}
                    <span style="display:inline-block;font-size:16px;font-weight:700;color:#1e293b;vertical-align:middle;">${maEscape(event)}</span>
                </div>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;color:#1e293b;line-height:1.6;">
                    <tr><td style="padding:3px 0;"><strong style="color:#64748b;">📍 Zona:</strong> ${maEscape(alert.area_desc)}</td></tr>
                    <tr><td style="padding:3px 0;"><strong style="color:#64748b;">📅 Inicio:</strong> ${fmtMadridLongDateTime(alert.effective ?? '')}</td></tr>
                    <tr><td style="padding:3px 0;"><strong style="color:#64748b;">⌚ Fin:</strong> ${fmtMadridLongDateTime(alert.expires ?? '')}</td></tr>
                </table>
                <p style="margin:12px 0 0;font-size:14px;color:#334155;line-height:1.6;">${maEscape(alert.description || 'Sin descripción detallada.')}</p>
                <div style="background:#fffbeb;border-left:3px solid #f59e0b;border-radius:0 8px 8px 0;padding:12px 14px;margin-top:12px;">
                    <p style="margin:0;font-size:13.5px;color:#92400e;line-height:1.6;"><strong>Instrucciones:</strong><br><em>${maEscape(alert.instruction || 'Siga las recomendaciones de protección civil.')}</em></p>
                </div>
            </div>
        `;
    }).join('');

    return maPage(`Tienes ${alerts.length} nuevos avisos`, `
        <h1 class="ma-h1" style="margin:0 0 8px;font-size:24px;font-weight:700;color:#1e293b;letter-spacing:-0.5px;line-height:1.3;">⚠️ Tienes ${alerts.length} ${alerts.length === 1 ? 'nuevo aviso' : 'nuevos avisos'} en tu zona</h1>
        <p style="margin:0 0 20px;font-size:14.5px;color:#64748b;line-height:1.6;">Se ha activado un aviso meteorológico para el código postal asociado a ${alerts.length === 1 ? 'esta zona' : 'estas zonas'}.</p>
        ${alertBlocks}
        <p style="margin:4px 0 0;font-size:13px;color:#64748b;line-height:1.6;">Recibes este correo porque estás suscrito a las alertas para el código postal asociado a estas zonas.</p>
    `, { unsubscribe: unsubscribeUrl })
}
