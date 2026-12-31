import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import nodemailer from "npm:nodemailer@11.4.1"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.95.3'
import { corsFor, timingSafeEqual } from '../_shared/cors.ts'
import { resolveAppUrl, resolveWorkerUrl } from '../_shared/origins.ts'
import { contactHtml, preferencesHtml, testHtml } from '../_shared/email-templates.ts'
import { generateUnsubscribeToken } from '../_shared/unsubscribe.ts'

const SMTP_USER = Deno.env.get('SMTP_USER')
const SMTP_PASS = Deno.env.get('SMTP_PASS')
const UNSUBSCRIBE_SECRET = Deno.env.get('UNSUBSCRIBE_SECRET')
const SUPPORT_EMAIL = Deno.env.get('SUPPORT_EMAIL') || 'ochentainueve@gmail.com'
const WORKER_URL = resolveWorkerUrl()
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
            html = testHtml(resolveAppUrl())
        } else {
            const payload = await req.json()
            const type = payload.type || 'confirmation'
            const name = payload.name || 'Usuario'
            const appUrl = payload.appUrl || resolveAppUrl()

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
                const token = await generateUnsubscribeToken(email, UNSUBSCRIBE_SECRET)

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
