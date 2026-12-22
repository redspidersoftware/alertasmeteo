import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsFor } from '../_shared/cors.ts'
import { verifyToken } from '../_shared/admin-token.ts'
import { HttpError, toHttpError } from '../_shared/errors.ts'

const WORKER_URL = (Deno.env.get('WORKER_URL') || 'https://aemet-supabase-service.alertasmeteo.workers.dev').replace(/\/$/, '')
const WORKER_USER = Deno.env.get('WORKER_USER')
const WORKER_PASS = Deno.env.get('WORKER_PASS')

// Whitelisted test endpoints (prevents SSRF)
const ALLOWED_TESTS = new Set([
    '/test-cron',
    '/test-image',
    '/test-info',
    '/test-email',
    '/test-map',
    '/test-summary',
    '/test-daily-forecast-telegram',
    '/test-telegram-summary',
    '/test-push-notification',
    '/test-national-prediction',
    '/test-twitter',
    '/health',
    '/api/health',
])

// Login to the worker and return the session cookie value (cached in isolate memory)
let cachedCookie: { value: string; expires: number } | null = null

async function getWorkerSession(force = false): Promise<string> {
    if (!force && cachedCookie && cachedCookie.expires > Date.now()) return cachedCookie.value
    if (!WORKER_USER || !WORKER_PASS) {
        throw new HttpError('Falta configuración en el servidor', 500)
    }
    const resp = await fetch(`${WORKER_URL}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `username=${encodeURIComponent(WORKER_USER)}&password=${encodeURIComponent(WORKER_PASS)}`,
        redirect: 'manual',
    })
    const setCookie = resp.headers.get('Set-Cookie') || ''
    const match = setCookie.match(/session=([^;]+)/)
    if (!match) {
        throw new HttpError("No se pudo autenticar contra el worker")
    }
    const cookie = `session=${match[1]}`
    cachedCookie = { value: cookie, expires: Date.now() + 9 * 60 * 1000 }
    return cookie
}

async function workerFetch(path: string, options: RequestInit = {}): Promise<Response> {
    let cookie = await getWorkerSession()
    let resp = await fetch(`${WORKER_URL}${path}`, {
        ...options,
        headers: { ...(options.headers || {}), 'Cookie': cookie },
        redirect: 'manual',
    })

    // Detectar caducidad de sesión: 401, redirección o invalidación
    if (resp.status === 401 || resp.status === 302) {
        cachedCookie = null
        cookie = await getWorkerSession(true)
        resp = await fetch(`${WORKER_URL}${path}`, {
            ...options,
            headers: { ...(options.headers || {}), 'Cookie': cookie },
            redirect: 'manual',
        })
    }

    return resp
}

async function workerGet(path: string): Promise<Response> {
    return await workerFetch(path, { method: 'GET' })
}

async function workerPost(path: string, body: unknown): Promise<Response> {
    return await workerFetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    })
}

function buildQuery(params: Record<string, unknown> | undefined): string {
    const qs = new URLSearchParams()
    if (params && typeof params === 'object') {
        for (const [k, v] of Object.entries(params)) {
            if (v !== undefined && v !== null && String(v).length > 0) qs.append(k, String(v))
        }
    }
    const s = qs.toString()
    return s ? `?${s}` : ''
}

serve(async (req: Request) => {
    const cors = corsFor(req)
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: cors })
    }

    const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), {
        status,
        headers: { ...cors, 'Content-Type': 'application/json' },
    })

    try {
        const { token, action, key, value, path, params } = await req.json()

        const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
        const supabaseServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
        const admin = createClient(supabaseUrl, supabaseServiceRoleKey, {
            auth: { autoRefreshToken: false, persistSession: false },
        })

        const valid = await verifyToken(token, admin)
        if (!valid) {
            return json({ success: false, error: 'Sesión no válida. Inicia sesión de nuevo.' }, 401)
        }

        if (action === 'get-config') {
            let resp = await workerGet('/api/config')
            let data = await resp.json()
            if (data && typeof data === 'object' && data.redirect === '/login') {
                cachedCookie = null
                resp = await workerGet('/api/config')
                data = await resp.json()
            }
            if (!data.success) throw new HttpError('Error leyendo configuración')
            // Never expose dashboard credentials to the client
            const cfg = { ...(data.config || {}) }
            delete cfg.dashboard_user
            delete cfg.dashboard_pass
            return json({ success: true, config: cfg })
        }

        if (action === 'save-config') {
            if (!key || value === undefined) throw new HttpError('Faltan key o value', 400)
            let resp = await workerPost('/api/save-config', { key, value })
            let data = await resp.json()
            if (data && typeof data === 'object' && data.redirect === '/login') {
                cachedCookie = null
                resp = await workerPost('/api/save-config', { key, value })
                data = await resp.json()
            }
            if (!data.success) throw new HttpError(data.message || 'Error al guardar')
            return json({ success: true })
        }

        if (action === 'get-users') {
            let resp = await workerGet('/api/users')
            let data = await resp.json()
            if (data && typeof data === 'object' && data.redirect === '/login') {
                cachedCookie = null
                resp = await workerGet('/api/users')
                data = await resp.json()
            }
            if (!data.success) throw new HttpError('Error leyendo usuarios')
            return json({ success: true, users: data.users || [] })
        }

        if (action === 'get-alerts') {
            let resp = await workerGet('/api/recent-alerts')
            let data = await resp.json()
            if (data && typeof data === 'object' && data.redirect === '/login') {
                cachedCookie = null
                resp = await workerGet('/api/recent-alerts')
                data = await resp.json()
            }
            if (!data.success) throw new HttpError('Error leyendo alertas')
            return json({ success: true, alerts: data.alerts || [] })
        }

        if (action === 'get-weather-alerts') {
            let resp = await workerGet(`/api/weather-alerts${buildQuery(params)}`)
            let data = await resp.json()
            if (data && typeof data === 'object' && data.redirect === '/login') {
                cachedCookie = null
                resp = await workerGet(`/api/weather-alerts${buildQuery(params)}`)
                data = await resp.json()
            }
            if (!data.success) throw new HttpError(data.message || 'Error leyendo alertas meteorológicas')
            return json({ success: true, stats: data.stats || {}, alerts: data.alerts || [] })
        }

        if (action === 'get-logs') {
            let resp = await workerGet(`/api/notification-logs${buildQuery(params)}`)
            let data = await resp.json()
            if (data && typeof data === 'object' && data.redirect === '/login') {
                cachedCookie = null
                resp = await workerGet(`/api/notification-logs${buildQuery(params)}`)
                data = await resp.json()
            }
            if (!data.success) throw new HttpError(data.message || 'Error leyendo notificaciones')
            return json({ success: true, stats: data.stats || {}, logs: data.logs || [] })
        }

        if (action === 'get-postal-codes') {
            const page = Number(params?.page ?? 0)
            if (!Number.isFinite(page) || page < 0 || page > 200) throw new HttpError('Página no válida', 400)
            let resp = await workerGet(`/api/postal-codes?page=${page}`)
            let data = await resp.json()
            if (data && typeof data === 'object' && data.redirect === '/login') {
                cachedCookie = null
                resp = await workerGet(`/api/postal-codes?page=${page}`)
                data = await resp.json()
            }
            if (!data.success) throw new HttpError(data.message || 'Error leyendo códigos postales')
            return json({ success: true, mappings: data.mappings || [] })
        }

        if (action === 'save-postal-code') {
            if (!params?.postal_code || !params?.aemet_zone_name || !params?.province) {
                throw new HttpError('Faltan datos del código postal', 400)
            }
            let resp = await workerPost('/api/save-postal-code', {
                postal_code: params.postal_code,
                aemet_zone_name: params.aemet_zone_name,
                province: params.province,
                old_postal_code: params.old_postal_code || params.postal_code,
            })
            let data = await resp.json()
            if (data && typeof data === 'object' && data.redirect === '/login') {
                cachedCookie = null
                resp = await workerPost('/api/save-postal-code', {
                    postal_code: params.postal_code,
                    aemet_zone_name: params.aemet_zone_name,
                    province: params.province,
                    old_postal_code: params.old_postal_code || params.postal_code,
                })
                data = await resp.json()
            }
            if (!data.success) throw new HttpError(data.message || 'Error al guardar el código postal')
            return json({ success: true })
        }

        if (action === 'delete-postal-code') {
            if (!params?.postal_code) throw new HttpError('Falta el código postal', 400)
            let resp = await workerPost('/api/delete-postal-code', { postal_code: params.postal_code })
            let data = await resp.json()
            if (data && typeof data === 'object' && data.redirect === '/login') {
                cachedCookie = null
                resp = await workerPost('/api/delete-postal-code', { postal_code: params.postal_code })
                data = await resp.json()
            }
            if (!data.success) throw new HttpError(data.message || 'Error al eliminar el código postal')
            return json({ success: true })
        }

        if (action === 'run-test') {
            if (!path || !ALLOWED_TESTS.has(path)) {
                throw new HttpError('Endpoint de test no permitido', 400)
            }
            const qs = new URLSearchParams()
            if (params && typeof params === 'object') {
                for (const [k, v] of Object.entries(params)) {
                    if (v !== undefined && v !== null && String(v).length > 0) qs.append(k, String(v))
                }
            }
            const suffix = qs.toString() ? `?${qs.toString()}` : ''
            let resp = await workerGet(`${path}${suffix}`)
            const cType = resp.headers.get('content-type') || ''

            // Si el endpoint devuelve una imagen binaria (ej. mapa estático)
            if (cType.startsWith('image/')) {
                const arrayBuffer = await resp.arrayBuffer()
                const bytes = new Uint8Array(arrayBuffer)
                let binary = ''
                for (let i = 0; i < bytes.byteLength; i++) {
                    binary += String.fromCharCode(bytes[i])
                }
                const base64 = btoa(binary)
                const dataUrl = `data:${cType};base64,${base64}`
                return json({ success: true, status: resp.status, data: { url: dataUrl }, text: dataUrl })
            }

            let text = await resp.text()
            let parsed: Record<string, unknown> | null = null
            try { parsed = JSON.parse(text) as Record<string, unknown> } catch { /* not json */ }

            // Si la sesión expiró y devolvió redirect /login
            if (parsed && typeof parsed === 'object' && parsed.redirect === '/login') {
                cachedCookie = null
                resp = await workerGet(`${path}${suffix}`)
                text = await resp.text()
                try { parsed = JSON.parse(text) } catch { /* not json */ }
            }

            const isInnerError = parsed && typeof parsed === 'object' && (
                parsed.success === false ||
                parsed.ok === false ||
                Boolean(parsed.error)
            )

            const ok = resp.ok && !isInnerError

            return json({ success: ok, status: resp.status, data: parsed, text })
        }

        throw new HttpError('Acción no reconocida', 400)

    } catch (error) {
        // Nunca `err.message` en crudo: el detalle se queda en el log
        const err = toHttpError(error, 'AdminWorker')
        return new Response(JSON.stringify({ success: false, error: err.message }), {
            status: err.status,
            headers: { ...cors, 'Content-Type': 'application/json' },
        })
    }
})
