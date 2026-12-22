import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import nodemailer from "npm:nodemailer"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const SMTP_USER = Deno.env.get('SMTP_USER')
const SMTP_PASS = Deno.env.get('SMTP_PASS')
const UNSUBSCRIBE_SECRET = Deno.env.get('UNSUBSCRIBE_SECRET')
const SUPPORT_EMAIL = Deno.env.get('SUPPORT_EMAIL') || 'ochentainueve@gmail.com'
const WORKER_URL = (Deno.env.get('WORKER_URL') || 'https://aemet-supabase-service.alertasmeteo.workers.dev').replace(/\/$/, '')
const WORKER_USER = Deno.env.get('WORKER_USER')
const WORKER_PASS = Deno.env.get('WORKER_PASS')
const ADMIN_PASS = Deno.env.get('ADMIN_PASS')

// Destino de los formularios de contacto: la clave 'support_email' de la
// configuración del dashboard (editable desde el panel admin) tiene
// prioridad sobre el secret SUPPORT_EMAIL.
let cachedSupportEmail: { value: string; expires: number } | null = null

async function resolveSupportEmail(): Promise<string> {
    if (cachedSupportEmail && cachedSupportEmail.expires > Date.now()) return cachedSupportEmail.value
    if (!WORKER_USER || !WORKER_PASS) return SUPPORT_EMAIL
    try {
        const login = await fetch(`${WORKER_URL}/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: `username=${encodeURIComponent(WORKER_USER)}&password=${encodeURIComponent(WORKER_PASS)}`,
            redirect: 'manual',
        })
        const match = (login.headers.get('Set-Cookie') || '').match(/session=([^;]+)/)
        if (!match) return SUPPORT_EMAIL
        const resp = await fetch(`${WORKER_URL}/api/config`, {
            headers: { 'Cookie': `session=${match[1]}` },
            redirect: 'manual',
        })
        const data = await resp.json()
        const value = typeof data?.config?.support_email === 'string' ? data.config.support_email.trim() : ''
        if (value.includes('@')) {
            cachedSupportEmail = { value, expires: Date.now() + 10 * 60 * 1000 }
            return value
        }
    } catch { /* sin configuración en el worker → secret */ }
    return SUPPORT_EMAIL
}

/* ── CORS con lista blanca (antes `*`): solo la app, localhost y los
   orígenes extra declarados en `CORS_ORIGINS` (separados por coma). */
const ALLOWED_ORIGINS = new Set([
    'https://alertasmeteo.vercel.app',
    'https://www.alertasmeteo.vercel.app',
    'https://aemet-supabase-service.alertasmeteo.workers.dev',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
])

function corsFor(req: Request): Record<string, string> {
    const headers: Record<string, string> = {
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Vary': 'Origin',
    }
    const origin = req.headers.get('Origin') || ''
    const extra = (Deno.env.get('CORS_ORIGINS') || '').split(',').map(s => s.trim()).filter(Boolean)
    if (origin && (ALLOWED_ORIGINS.has(origin) || extra.includes(origin))) {
        headers['Access-Control-Allow-Origin'] = origin
    }
    return headers
}

// Comparación a tiempo constante
function timingSafeEqual(a: string, b: string): boolean {
    if (a.length !== b.length) return false
    let result = 0
    for (let i = 0; i < a.length; i++) {
        result |= a.charCodeAt(i) ^ b.charCodeAt(i)
    }
    return result === 0
}

/* ── Rate-limit por IP (deuda técnica: «enviar un correo a cualquier
   dirección»). Mismo esquema que el resto del proyecto: contador en
   `app_config`, ventana de 1 min, techo de 6 envíos por minuto e IP.
   Si Supabase no responde se deja pasar (no queremos cortar el correo
   legítimo por una caída de la BD). */
const EMAIL_MAX_PER_MINUTE = 6
const EMAIL_WINDOW_MS = 60 * 1000

function serviceClient() {
    return createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
        auth: { autoRefreshToken: false, persistSession: false },
    })
}

async function rateLimitEmail(admin: ReturnType<typeof serviceClient>, ip: string): Promise<number> {
    try {
        const key = 'sendmail_req_ip_' + ip.replace(/[^0-9a-z.:[\]-]/gi, '').slice(0, 64)
        const { data } = await admin.from('app_config').select('value').eq('key', key).maybeSingle()
        const raw = String((data as { value?: unknown } | null)?.value ?? '').replace(/^"|"$/g, '')
        const [countStr, startStr] = (raw || '0:0').split(':')
        let count = parseInt(countStr, 10) || 0
        let start = parseInt(startStr, 10) || 0
        if (!start || Date.now() - start > EMAIL_WINDOW_MS) { count = 0; start = Date.now() }
        count += 1
        await admin.from('app_config').upsert(
            { key, value: `${count}:${start}`, description: 'Peticiones de envío de correo por IP (n:inicio de ventana en ms)' },
            { onConflict: 'key' },
        )
        if (count <= EMAIL_MAX_PER_MINUTE) return 0
        return Math.ceil((start + EMAIL_WINDOW_MS - Date.now()) / 1000)
    } catch {
        return 0
    }
}

const UNSUB_TTL_SECONDS = 90 * 24 * 60 * 60 // 90 días: el enlace caduca

async function generateToken(email: string): Promise<string> {
    const exp = Math.floor(Date.now() / 1000) + UNSUB_TTL_SECONDS
    const key = await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(UNSUBSCRIBE_SECRET),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"]
    )
    // Token con caducidad: `<hex>.<exp>` (firma de "email|exp"). Lo verifica
    // la Edge Function `direct-unsubscribe`.
    const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${email.toLowerCase().trim()}|${exp}`))
    const hex = Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, '0')).join('')
    return `${hex}.${exp}`
}

const escapeHtml = (v: string): string => String(v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

/* ────────────────────────────────────────────────────────────
   Plantillas HTML de correo (diseño responsive, estilos en línea
   para compatibilidad con clientes de correo + @media para móvil).
   ──────────────────────────────────────────────────────────── */

const BRAND = {
    name: 'MeteoAlerta',
    tagline: 'Alertas meteorológicas en tiempo real',
    primary: '#003f87',
    accent: '#2563eb',
    ink: '#1e293b',
    muted: '#64748b',
    light: '#f8fafc',
    border: '#e2e8f0',
}

// Estilos globales: sólo clases para los media queries; el CSS crítico
// va en línea en cada elemento por si el cliente bloquea <style>.
const baseStyles = `
    <style>
        .ma-body { -webkit-text-size-adjust: 100%; }
        @media (max-width: 480px) {
            .ma-card { border-radius: 0 !important; border-left: none !important; border-right: none !important; }
            .ma-pad { padding: 22px 18px !important; }
            .ma-head { padding: 22px 18px !important; }
            .ma-foot { padding: 18px 14px !important; }
            .ma-btn a { display: block !important; width: 100% !important; box-sizing: border-box; text-align: center; }
            .ma-h1 { font-size: 21px !important; }
        }
    </style>
`

function pill(text: string, bg: string, fg: string): string {
    return `<span style="display:inline-block;background:${bg};color:${fg};font-size:12.5px;font-weight:600;padding:5px 12px;border-radius:999px;margin:0 6px 6px 0;line-height:1.4;">${escapeHtml(text)}</span>`
}

function severityPill(sev: string): string {
    const map: Record<string, [string, string]> = {
        red: ['#fee2e2', '#b91c1c'],
        orange: ['#ffedd5', '#c2410c'],
        yellow: ['#fef9c3', '#a16207'],
        green: ['#dcfce7', '#15803d'],
    }
    const label = ({
        red: 'Rojo (Extremo)',
        orange: 'Naranja (Importante)',
        yellow: 'Amarillo (Riesgo)',
        green: 'Sin riesgo',
    } as Record<string, string>)[sev] || sev
    const [bg, fg] = map[sev] || ['#e2e8f0', '#334155']
    return pill(label, bg, fg)
}

function button(href: string, label: string): string {
    return `
        <table role="presentation" cellpadding="0" cellspacing="0" class="ma-btn" style="margin:24px 0 8px;">
            <tr>
                <td style="background:${BRAND.accent};border-radius:10px;">
                    <a href="${href}" style="display:inline-block;background:${BRAND.accent};color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;padding:13px 28px;border-radius:10px;">
                        ${escapeHtml(label)}
                    </a>
                </td>
            </tr>
        </table>
    `
}

function footer(appUrl: string, opts: { unsubscribe?: string } = {}): string {
    const unsub = opts.unsubscribe ? `
        <p style="margin:14px 0 0;font-size:12.5px;color:${BRAND.muted};line-height:1.6;">
            ¿Ya no deseas recibir estos correos?
            <a href="${opts.unsubscribe}" style="color:#dc2626;font-weight:600;text-decoration:underline;">
                Darse de baja y eliminar mi cuenta
            </a>
        </p>` : ''
    return `
        <td class="ma-foot" style="background:${BRAND.light};border-top:1px solid ${BRAND.border};padding:20px 32px;text-align:center;">
            <p style="margin:0;font-size:13px;color:${BRAND.muted};line-height:1.7;">
                <strong style="color:${BRAND.primary};">${BRAND.name}</strong> · Avisos y prevención meteorológica<br>
                <a href="${appUrl}" style="color:${BRAND.accent};text-decoration:none;">${appUrl.replace(/^https?:\/\//, '')}</a>
            </p>
            ${unsub}
            <p style="margin:12px 0 0;font-size:11px;color:#94a3b8;">
                © ${new Date().getFullYear()} ${BRAND.name}. Este es un mensaje automático.
            </p>
        </td>
    `
}

function page(opts: { title: string; content: string; appUrl: string; unsubscribe?: string; token?: string }): string {
    const unsubLink = opts.unsubscribe
        ? `${opts.appUrl}/unsubscribe?email=${encodeURIComponent(opts.unsubscribe)}&token=${opts.token || ''}`
        : ''
    return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(opts.title)}</title>
${baseStyles}
</head>
<body class="ma-body" style="margin:0;padding:0;background:#eef2f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f7;">
<tr><td align="center" style="padding:28px 12px;">
    <table role="presentation" width="100%" class="ma-card" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid ${BRAND.border};border-radius:16px;overflow:hidden;box-shadow:0 4px 16px rgba(15,23,42,0.06);">
        <tr>
            <td class="ma-head" style="background:linear-gradient(135deg,${BRAND.primary} 0%,${BRAND.accent} 100%);padding:26px 32px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                    <tr>
                        <td style="vertical-align:middle;">
                            <span style="font-size:24px;line-height:1;">⛅</span>
                            <span style="color:#ffffff;font-size:21px;font-weight:700;letter-spacing:-0.4px;vertical-align:middle;">&nbsp;${BRAND.name}</span>
                            <div style="color:#bfdbfe;font-size:12.5px;margin-top:6px;">${BRAND.tagline}</div>
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
        <tr>
            <td class="ma-pad" style="padding:28px 32px;">
                ${opts.content}
            </td>
        </tr>
        ${footer(opts.appUrl, { unsubscribe: unsubLink })}
    </table>
</td></tr>
</table>
</body>
</html>`
}

function h1(text: string): string {
    return `<h1 class="ma-h1" style="margin:0 0 12px;font-size:24px;font-weight:700;color:${BRAND.ink};letter-spacing:-0.5px;line-height:1.3;">${escapeHtml(text)}</h1>`
}

function paragraph(text: string): string {
    return `<p style="margin:0 0 16px;font-size:15px;color:${BRAND.ink};line-height:1.65;">${escapeHtml(text)}</p>`
}

function labelRow(label: string, valueHtml: string): string {
    return `
        <tr>
            <td style="padding:13px 0;border-bottom:1px solid ${BRAND.border};vertical-align:top;">
                <div style="font-size:11px;font-weight:700;letter-spacing:0.6px;text-transform:uppercase;color:${BRAND.muted};margin-bottom:7px;">${escapeHtml(label)}</div>
                <div style="font-size:14.5px;color:${BRAND.ink};line-height:1.6;">${valueHtml}</div>
            </td>
        </tr>
    `
}

function metaCard(rowsHtml: string): string {
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.light};border:1px solid ${BRAND.border};border-radius:12px;margin:0 0 20px;padding:0 18px;box-sizing:border-box;">${rowsHtml}</table>`
}

/** Correo de prueba SMTP (GET): confirma que la conexión funciona. */
function testHtml(): string {
    const fecha = new Date().toLocaleString('es-ES', { dateStyle: 'long', timeStyle: 'short' })
    const content = `
        <div style="text-align:center;margin:4px 0 20px;">
            <span style="display:inline-block;width:52px;height:52px;line-height:52px;border-radius:50%;background:#dcfce7;color:#15803d;font-size:26px;font-weight:700;">✓</span>
        </div>
        ${h1('Conexión SMTP correcta')}
        <p style="margin:0 0 20px;font-size:15px;color:${BRAND.ink};line-height:1.65;text-align:center;">
            La conexión SMTP funciona correctamente. Nodemailer ha enviado este correo de prueba sin problemas.
        </p>
        ${metaCard(`
            ${labelRow('Resultado', '<span style="color:#15803d;font-weight:600;">Correcto</span>')}
            ${labelRow('Fecha', escapeHtml(fecha))}
        `)}
    `
    return page({ title: 'Prueba de conexión SMTP', content, appUrl: 'https://alertasmeteo.vercel.app' })
}

/** Correo del formulario de contacto (llega al buzón de soporte). */
function contactHtml(opts: { name: string; email: string; subject: string; message: string; appUrl: string }): string {
    const content = `
        <div style="margin:0 0 18px;">
            <span style="display:inline-block;background:#eff6ff;color:#1d4ed8;font-size:11.5px;font-weight:700;letter-spacing:0.5px;text-transform:uppercase;padding:5px 12px;border-radius:999px;">Formulario de contacto</span>
        </div>
        ${h1('Nuevo mensaje de contacto')}
        ${metaCard(`
            ${labelRow('De', `${escapeHtml(opts.name)} &lt;${escapeHtml(opts.email)}&gt;`)}
            ${labelRow('Asunto', escapeHtml(opts.subject))}
        `)}
        <div style="border-left:3px solid ${BRAND.accent};background:${BRAND.light};border-radius:0 10px 10px 0;padding:16px 18px;">
            <p style="margin:0;font-size:15px;color:${BRAND.ink};line-height:1.65;white-space:pre-wrap;">${escapeHtml(opts.message)}</p>
        </div>
    `
    return page({ title: opts.subject, content, appUrl: opts.appUrl })
}

/** Confirmación de preferencias actualizadas (lo recibe el usuario). */
function preferencesHtml(opts: {
    name: string
    appUrl: string
    severities: string[]
    eventTypes: string[]
    dailyForecast: boolean
    unsubscribeEmail: string
    unsubscribeToken: string
}): string {
    const sevHtml = opts.severities.length
        ? opts.severities.map(severityPill).join('')
        : pill('Todas', '#e2e8f0', '#334155')
    const typeHtml = opts.eventTypes.length
        ? opts.eventTypes.map(t => pill(t, '#eff6ff', '#1d4ed8')).join('')
        : pill('Todos', '#e2e8f0', '#334155')
    const dailyHtml = opts.dailyForecast
        ? pill('Activado', '#dcfce7', '#15803d')
        : pill('Desactivado', '#e2e8f0', '#475569')

    const content = `
        ${h1(`¡Hola, ${opts.name}!`)}
        ${paragraph('Hemos actualizado tus preferencias de visualización de alertas meteorológicas. A partir de ahora verás los avisos filtrados según esta configuración.')}
        ${metaCard(`
            ${labelRow('Resumen diario Telegram', dailyHtml)}
            ${labelRow('Niveles de gravedad', sevHtml)}
            ${labelRow('Tipos de avisos', typeHtml)}
        `)}
        ${button(opts.appUrl, 'Abrir MeteoAlerta')}
        <p style="margin:16px 0 0;font-size:13.5px;color:${BRAND.muted};line-height:1.6;">
            Puedes cambiar estos filtros en cualquier momento desde tu perfil dentro de la aplicación.
        </p>
    `
    return page({
        title: 'Preferencias actualizadas',
        content,
        appUrl: opts.appUrl,
        unsubscribe: opts.unsubscribeEmail,
        token: opts.unsubscribeToken,
    })
}

serve(async (req: Request) => {
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsFor(req) })
    }

    const cors = corsFor(req)
    const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
        new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', ...extra } })

    try {
        const isTest = req.method === 'GET'

        if (!SMTP_USER || !SMTP_PASS) {
            throw new Error("SMTP_USER or SMTP_PASS secrets are not set in Supabase project settings.")
        }
        if (!UNSUBSCRIBE_SECRET) {
            throw new Error("UNSUBSCRIBE_SECRET secret is not set in Supabase project settings.")
        }

        const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown'

        // Deuda técnica «envío de correo abierto»: primero el techo por IP.
        const retryAfter = await rateLimitEmail(serviceClient(), ip)
        if (retryAfter > 0) {
            return json({ success: false, error: 'Demasiadas peticiones. Inténtalo de nuevo en unos segundos.' }, 429, { 'Retry-After': String(retryAfter) })
        }

        // El GET de prueba enviaba un correo a SMTP_USER sin pedir nada:
        // ahora exige la contraseña del panel (cabecera Authorization).
        if (isTest) {
            const auth = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
            if (!ADMIN_PASS || !timingSafeEqual(auth, ADMIN_PASS)) {
                return json({ success: false, error: 'No autorizado.' }, 401)
            }
        }

        let email: string, subject: string, html: string;

        if (isTest) {
            email = SMTP_USER
            subject = "Prueba de conexión SMTP (Nodemailer)"
            html = testHtml()
        } else {
            const payload = await req.json()
            const type = payload.type || 'confirmation'
            const name = payload.name || 'Usuario'
            const appUrl = payload.appUrl || "https://alertasmeteo.vercel.app"

            if (type === 'contact') {
                subject = `[Contacto] ${payload.subject || 'Sin asunto'}`
                html = contactHtml({
                    name,
                    email: payload.email || 'No proporcionado',
                    subject: payload.subject || 'Sin asunto',
                    message: payload.message || 'Sin mensaje',
                    appUrl,
                })
                email = await resolveSupportEmail()
            } else {
                /* Deuda técnica «enviar un correo a cualquier dirección»: el
                   destino tiene que ser el correo del USUARIO AUTENTICADO.
                   `supabase.functions.invoke` manda el JWT de la sesión en la
                   cabecera Authorization; sin sesión (o con un correo que no es
                   el suyo) no se envía nada. */
                const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
                const anon = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_ANON_KEY') ?? '')
                const { data: userData, error: userError } = await anon.auth.getUser(jwt)
                const target = String(payload.email || '').trim().toLowerCase()
                if (userError || !userData?.user) {
                    return json({ success: false, error: 'Sesión no válida: inicia sesión para recibir este correo.' }, 401)
                }
                if (!target || userData.user.email?.toLowerCase() !== target) {
                    console.warn('[SendConfirmation] Rechazado: el destino no es el usuario autenticado.')
                    return json({ success: false, error: 'El destino del correo no coincide con la sesión activa.' }, 403)
                }
                email = target
                const preferences = payload.preferences || {}

                const severities: string[] = preferences.preferredSeverities?.length
                    ? preferences.preferredSeverities
                    : []
                const eventTypes: string[] = preferences.preferredEventTypes?.length
                    ? [...preferences.preferredEventTypes].sort()
                    : []
                const dailyForecast = preferences.dailyForecast !== false
                const token = await generateToken(email)

                subject = "Tus preferencias de alertas han sido actualizadas"
                html = preferencesHtml({
                    name,
                    appUrl,
                    severities,
                    eventTypes,
                    dailyForecast,
                    unsubscribeEmail: email,
                    unsubscribeToken: token,
                })
            }
        }

        const transporter = nodemailer.createTransport({
            host: "smtp.gmail.com",
            port: 465,
            secure: true,
            auth: {
                user: SMTP_USER,
                pass: SMTP_PASS,
            },
        });

        await transporter.sendMail({
            from: `"MeteoAlerta" <${SMTP_USER}>`,
            to: email,
            subject: subject,
            html: html,
        });

        return json({ success: true })

    } catch (error) {
        // Sin err.message en la respuesta: puede filtrar detalles internos
        // de Supabase o del SMTP. El detalle va al log, no al cliente.
        console.error('[SendConfirmation] Error:', error instanceof Error ? error.message : error)
        return json({ success: false, error: 'Error interno al enviar el correo. Inténtalo de nuevo.' }, 500)
    }
})
