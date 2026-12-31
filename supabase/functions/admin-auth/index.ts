import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.95.3'
import { corsFor, timingSafeEqual } from '../_shared/cors.ts'
import { cfgGet, cfgSet } from '../_shared/config.ts'
import { HttpError, toHttpError } from '../_shared/errors.ts'

const ADMIN_USERNAME = Deno.env.get('ADMIN_USERNAME')
const ADMIN_PASS = Deno.env.get('ADMIN_PASS')
const ADMIN_TOKEN_SECRET = Deno.env.get('ADMIN_TOKEN_SECRET')

const delay = (ms: number) => new Promise(r => setTimeout(r, ms))

/* ── Rate-limit persistente del login (deuda técnica: solo había un delay
   fijo de 500 ms). Contador en `app_config`, espejo del login del Worker:
   5 fallos en una ventana de 15 min → bloqueo de 15 min con Retry-After.
   Si Supabase no responde se deja pasar (el chequeo de credenciales sigue
   siendo obligatorio) para no dejar al admin sin acceso por una caída. */
const MAX_FAILS = 5
const WINDOW_MS = 15 * 60 * 1000
const LOCK_MS = 15 * 60 * 1000
const FAIL_DELAY_MS = 500

function adminClient() {
    const url = Deno.env.get('SUPABASE_URL') ?? ''
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
}

/** Segundos de espera si hay un bloqueo activo; `null` = puede entrar. */
async function lockRetryAfter(admin: ReturnType<typeof adminClient>): Promise<number | null> {
    const raw = await cfgGet(admin, 'admin_login_lock')
    const until = parseInt(raw || '0', 10) || 0
    if (until > Date.now()) return Math.ceil((until - Date.now()) / 1000)
    return null
}

/** Registra un fallo; al llegar a MAX_FAILS activa el bloqueo. */
async function registerFail(admin: ReturnType<typeof adminClient>): Promise<void> {
    const raw = await cfgGet(admin, 'admin_login_fails') // formato `${n}:${inicioVentanaMs}`
    let n = 0
    let start = 0
    if (raw) {
        const [a, b] = raw.split(':')
        n = parseInt(a, 10) || 0
        start = parseInt(b, 10) || 0
    }
    if (!start || Date.now() - start > WINDOW_MS) {
        n = 0
        start = Date.now()
    }
    n += 1
    if (n >= MAX_FAILS) {
        await cfgSet(admin, 'admin_login_lock', String(Date.now() + LOCK_MS), 'Bloqueo de login del panel tras intentos fallidos')
        await cfgSet(admin, 'admin_login_fails', '0', 'Intentos fallidos de login del panel (ventana reiniciada al bloquear)')
        console.warn(`[AdminAuth] Bloqueo de login activado durante ${LOCK_MS / 60000} min`)
    } else {
        await cfgSet(admin, 'admin_login_fails', `${n}:${start}`, 'Intentos fallidos de login del panel (n:inicio de ventana en ms)')
    }
}

async function clearFails(admin: ReturnType<typeof adminClient>): Promise<void> {
    const raw = await cfgGet(admin, 'admin_login_fails')
    if (raw && raw !== '0') {
        await cfgSet(admin, 'admin_login_fails', '0', 'Intentos fallidos de login del panel (reset al acertar)')
    }
}

async function signToken(username: string, expiresAt: number): Promise<string> {
    const payload = `${username}:${expiresAt}`
    const key = await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(ADMIN_TOKEN_SECRET),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"]
    )
    const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload))
    const hex = Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, '0')).join('')
    return `${expiresAt}.${hex}`
}

serve(async (req: Request) => {
    const cors = corsFor(req)
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: cors })
    }

    try {
        if (!ADMIN_USERNAME || !ADMIN_PASS || !ADMIN_TOKEN_SECRET) {
            throw new HttpError('Falta configuración en el servidor', 500)
        }

        const body = await req.json()

        // Logout: invalida TODOS los tokens de admin emitidos hasta ahora
        // (admin-api y admin-worker comprueban `admin_token_not_before`).
        if (body?.action === 'logout') {
            const admin = adminClient()
            await cfgSet(admin, 'admin_token_not_before', String(Date.now()),
                'Logout del panel: tokens admin emitidos antes de esta fecha quedan inválidos')
            console.log('[AdminAuth] Logout: token de panel revocado')
            return new Response(JSON.stringify({ success: true }), {
                status: 200,
                headers: { ...cors, 'Content-Type': 'application/json' },
            })
        }

        const { username, password } = body ?? {}

        if (!username || !password) {
            throw new HttpError("Usuario y contraseña requeridos", 400)
        }

        const admin = adminClient()

        const retryAfter = await lockRetryAfter(admin)
        if (retryAfter !== null) {
            return new Response(JSON.stringify({
                success: false,
                error: `Demasiados intentos fallidos. Inténtalo de nuevo en ${Math.ceil(retryAfter / 60)} min.`,
            }), {
                status: 429,
                headers: { ...cors, 'Content-Type': 'application/json', 'Retry-After': String(retryAfter) },
            })
        }

        const userOk = timingSafeEqual(String(username), ADMIN_USERNAME)
        const passOk = timingSafeEqual(String(password), ADMIN_PASS)

        if (!userOk || !passOk) {
            await registerFail(admin)
            // Delay para frenar la fuerza bruta
            await delay(FAIL_DELAY_MS)
            console.warn('[AdminAuth] Login fallido')
            return new Response(JSON.stringify({ success: false, error: 'Credenciales incorrectas' }), {
                status: 401,
                headers: { ...cors, 'Content-Type': 'application/json' },
            })
        }

        await clearFails(admin)

        const expiresAt = Date.now() + (12 * 60 * 60 * 1000) // 12 hours
        const token = await signToken(ADMIN_USERNAME, expiresAt)

        console.log('[AdminAuth] Login OK')
        return new Response(JSON.stringify({ success: true, token, expiresAt }), {
            status: 200,
            headers: { ...cors, 'Content-Type': 'application/json' },
        })

    } catch (error) {
        // Nunca `err.message` en crudo: el detalle se queda en el log
        const err = toHttpError(error, 'AdminAuth')
        return new Response(JSON.stringify({ success: false, error: err.message }), {
            status: err.status,
            headers: { ...cors, 'Content-Type': 'application/json' },
        })
    }
})
