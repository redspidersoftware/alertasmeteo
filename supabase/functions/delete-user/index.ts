import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

/* CORS con lista blanca (deuda técnica: antes `*`): solo la app, localhost y
   los orígenes extra declarados en `CORS_ORIGINS` (separados por coma). */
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

const delay = (ms: number) => new Promise(r => setTimeout(r, ms))

/* ── Rate-limit por IP (deuda técnica: "sin protección propia ni log de
   intentos"). Contadores en `app_config`, mismo patrón que el login del
   Worker: 10 fallos en 10 min → bloqueo de 15 min con Retry-After. La
   contraseña ya se verifica contra Supabase Auth; esto solo frena el
   martilleo. Si Supabase no responde, se deja pasar (la verificación de
   credenciales sigue siendo obligatoria). */
const MAX_FAILS = 10
const WINDOW_MS = 10 * 60 * 1000
const LOCK_MS = 15 * 60 * 1000
const FAIL_DELAY_MS = 300

type Admin = ReturnType<typeof createClient>

async function cfgGet(admin: Admin, key: string): Promise<string> {
    try {
        const { data } = await admin.from('app_config').select('value').eq('key', key).maybeSingle()
        const v = (data as { value?: unknown } | null)?.value
        if (v === null || v === undefined) return ''
        return String(v).replace(/^"|"$/g, '')
    } catch { return '' }
}

async function cfgSet(admin: Admin, key: string, value: string, description?: string): Promise<void> {
    try {
        const row: Record<string, unknown> = { key, value }
        if (description) row.description = description
        await admin.from('app_config').upsert(row, { onConflict: 'key' })
    } catch (e) {
        console.error(`[DeleteUser] No se pudo guardar ${key}:`, e)
    }
}

/** Hash corto de la IP para no guardar direcciones en claro en app_config. */
async function ipHash(ip: string): Promise<string> {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip))
    return Array.from(new Uint8Array(digest)).slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('')
}

async function lockRetryAfter(admin: Admin, hash: string): Promise<number | null> {
    const raw = await cfgGet(admin, `deluser_lock_${hash}`)
    const until = parseInt(raw || '0', 10) || 0
    if (until > Date.now()) return Math.ceil((until - Date.now()) / 1000)
    return null
}

async function registerFail(admin: Admin, hash: string): Promise<void> {
    const key = `deluser_fails_${hash}`
    const raw = await cfgGet(admin, key) // formato `${n}:${inicioVentanaMs}`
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
        await cfgSet(admin, `deluser_lock_${hash}`, String(Date.now() + LOCK_MS), 'Bloqueo de bajas de cuenta por IP (hash)')
        await cfgSet(admin, key, '0', 'Intentos fallidos de baja de cuenta (ventana reiniciada al bloquear)')
        console.warn(`[DeleteUser] Bloqueo por IP activado (${LOCK_MS / 60000} min)`)
    } else {
        await cfgSet(admin, key, `${n}:${start}`, 'Intentos fallidos de baja de cuenta (n:inicio de ventana en ms)')
    }
}

async function clearFails(admin: Admin, hash: string): Promise<void> {
    const key = `deluser_fails_${hash}`
    const raw = await cfgGet(admin, key)
    if (raw && raw !== '0') {
        await cfgSet(admin, key, '0', 'Intentos fallidos de baja de cuenta (reset al acertar)')
    }
}

/** Añade una entrada al registro de auditoría del panel (`admin_audit_log`).
   Mismo formato que el frontend: { t, who, what }, más reciente primero,
   tope de 100. Riesgo de carrera con una escritura simultánea del panel:
   solo se perdería una entrada en esa ventana, aceptado. */
async function audit(admin: Admin, who: string, what: string): Promise<void> {
    try {
        const { data } = await admin.from('app_config').select('value').eq('key', 'admin_audit_log').maybeSingle()
        let entries: unknown[] = []
        const raw = (data as { value?: unknown } | null)?.value
        if (raw !== null && raw !== undefined) {
            try {
                const parsed = JSON.parse(String(raw).replace(/^"|"$/g, ''))
                if (Array.isArray(parsed)) entries = parsed
            } catch { /* valor ilegible: empezamos de cero */ }
        }
        const next = [{ t: new Date().toISOString(), who, what }, ...entries].slice(0, 100)
        await admin.from('app_config').upsert(
            { key: 'admin_audit_log', value: JSON.stringify(next), description: 'Registro de auditoría del panel (más reciente primero)' },
            { onConflict: 'key' },
        )
    } catch (e) {
        console.error('[DeleteUser] audit error:', e)
    }
}

serve(async (req: Request) => {
    // Handle CORS preflight
    const cors = corsFor(req)
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: cors })
    }

    try {
        const payload = await req.json()
        const { email, password } = payload

        if (!email || !password) {
            throw new Error("Email and password are required")
        }

        const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
        const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
        const supabaseServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

        // 1. Rate-limit por IP (antes de tocar Auth)
        const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown'
        const hash = await ipHash(ip)
        const admin = createClient(supabaseUrl, supabaseServiceRoleKey, {
            auth: { autoRefreshToken: false, persistSession: false },
        })

        const retryAfter = await lockRetryAfter(admin, hash)
        if (retryAfter !== null) {
            await audit(admin, String(email).slice(0, 120), `Baja bloqueada: demasiados intentos desde esta IP (${ip})`)
            return new Response(JSON.stringify({
                success: false,
                error: `Demasiados intentos fallidos. Inténtalo de nuevo en ${Math.ceil(retryAfter / 60)} min.`,
            }), {
                status: 429,
                headers: { ...cors, 'Content-Type': 'application/json', 'Retry-After': String(retryAfter) },
            })
        }

        // 2. Initial client to verify the user identity
        const supabase = createClient(supabaseUrl, supabaseAnonKey)

        console.log(`[DeleteUser] Attempting to verify identity for: ${email}`)

        const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
            email,
            password,
        })

        if (authError || !authData.user) {
            console.error(`[DeleteUser] Verification failed for ${email}:`, authError?.message)
            await registerFail(admin, hash)
            await delay(FAIL_DELAY_MS)
            await audit(admin, String(email).slice(0, 120), 'Baja de cuenta rechazada: credenciales inválidas')
            return new Response(JSON.stringify({
                success: false,
                error: 'Credenciales inválidas. No se pudo verificar la identidad para eliminar la cuenta.'
            }), {
                status: 401,
                headers: { ...cors, 'Content-Type': 'application/json' },
            })
        }

        await clearFails(admin, hash)

        const userId = authData.user.id
        console.log(`[DeleteUser] User verified. ID: ${userId}. Proceeding with deletion...`)

        // 3. Create Admin client for deletion (ya creado arriba como `admin`)

        // Delete from public.users first (if not cascaded)
        // We do this manually to be safe
        const { error: dbError } = await admin
            .from('users')
            .delete()
            .eq('id', userId)

        if (dbError) {
            console.warn(`[DeleteUser] Warning: Error deleting from public.users table (might already be deleted or schema issue):`, dbError.message)
            // We continue anyway, as the main goal is auth deletion
        }

        // 4. Delete from auth.users (This is the critical part)
        const { error: deleteError } = await admin.auth.admin.deleteUser(userId)

        if (deleteError) {
            console.error(`[DeleteUser] Error deleting from auth.users:`, deleteError.message)
            await audit(admin, String(email).slice(0, 120), `Fallo al eliminar la cuenta: ${deleteError.message.slice(0, 150)}`)
            throw deleteError
        }

        console.log(`[DeleteUser] Successfully deleted user: ${email}`)
        await audit(admin, String(email).slice(0, 120), 'Cuenta eliminada por el usuario (baja desde /unsubscribe)')

        return new Response(JSON.stringify({
            success: true,
            message: "User account deleted permanently from both auth and public tables."
        }), {
            status: 200,
            headers: { ...cors, 'Content-Type': 'application/json' },
        })

    } catch (error) {
        const err = error as Error
        console.error("[DeleteUser Error]", err.message)
        return new Response(JSON.stringify({
            success: false,
            error: err.message
        }), {
            status: 500,
            headers: { ...cors, 'Content-Type': 'application/json' },
        })
    }
})
