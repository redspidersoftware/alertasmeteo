import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const ADMIN_TOKEN_SECRET = Deno.env.get('ADMIN_TOKEN_SECRET')
const ADMIN_USERNAME = Deno.env.get('ADMIN_USERNAME')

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

// Comparación a tiempo constante (deuda técnica: antes `===`)
function timingSafeEqual(a: string, b: string): boolean {
    if (a.length !== b.length) return false
    let result = 0
    for (let i = 0; i < a.length; i++) {
        result |= a.charCodeAt(i) ^ b.charCodeAt(i)
    }
    return result === 0
}

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000 // caducidad fija con la que emite el token admin-auth
let notBeforeCache: { value: number; at: number } | null = null

/** Revocación global: el logout del panel escribe `admin_token_not_before`. */
async function getTokenNotBefore(admin: ReturnType<typeof createClient>): Promise<number> {
    if (notBeforeCache && Date.now() - notBeforeCache.at < 30_000) return notBeforeCache.value
    let v = 0
    try {
        const { data } = await admin.from('app_config').select('value').eq('key', 'admin_token_not_before').maybeSingle()
        const raw = (data as { value?: unknown } | null)?.value
        v = parseInt(String(raw ?? '0').replace(/^"|"$/g, ''), 10) || 0
    } catch {
        v = 0 // sin lectura no bloqueamos (disponibilidad); la caducidad de 12 h sigue activa
    }
    notBeforeCache = { value: v, at: Date.now() }
    return v
}

async function verifyToken(token: string, admin: ReturnType<typeof createClient>): Promise<boolean> {
    if (!ADMIN_TOKEN_SECRET || !ADMIN_USERNAME || !token) return false
    const parts = token.split('.')
    if (parts.length !== 2) return false
    const expiresAt = parseInt(parts[0], 10)
    if (!expiresAt || Date.now() > expiresAt) return false

    // Revocación: como el TTL es fijo, iat = expiresAt - TTL
    const issuedAt = expiresAt - TOKEN_TTL_MS
    if (issuedAt < await getTokenNotBefore(admin)) return false

    const payload = `${ADMIN_USERNAME}:${expiresAt}`
    const key = await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(ADMIN_TOKEN_SECRET),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"]
    )
    const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload))
    const expected = Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, '0')).join('')
    return timingSafeEqual(expected, parts[1])
}

serve(async (req: Request) => {
    const cors = corsFor(req)
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: cors })
    }

    try {
        const { token, action, userId, targetEmail } = await req.json()

        const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
        const supabaseServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

        const adminSupabase = createClient(supabaseUrl, supabaseServiceRoleKey, {
            auth: { autoRefreshToken: false, persistSession: false }
        })

        const valid = await verifyToken(token, adminSupabase)
        if (!valid) {
            return new Response(JSON.stringify({ success: false, error: 'Sesión no válida. Inicia sesión de nuevo.' }), {
                status: 401,
                headers: { ...cors, 'Content-Type': 'application/json' },
            })
        }

        if (action === 'list') {
            // Public users profile data
            const { data: publicUsers, error: pubError } = await adminSupabase
                .from('users')
                .select('*')
                .order('created_at', { ascending: false })

            if (pubError) throw pubError

            // Auth users for email verification status
            const { data: authData, error: authError } = await adminSupabase.auth.admin.listUsers()
            if (authError) throw authError

            const authMap = new Map(authData.users.map(u => [u.id, u]))

            const users = (publicUsers || []).map(u => {
                const auth = authMap.get(u.id)
                return {
                    id: u.id,
                    name: u.name,
                    email: u.email,
                    phone: u.phone,
                    postalCode: u.postal_code,
                    language: u.language,
                    isVerified: u.is_verified ?? auth?.email_confirmed_at != null,
                    createdAt: u.created_at,
                    preferredSeverities: u.preferred_severities || [],
                    preferredEventTypes: u.preferred_event_types || [],
                }
            })

            const stats = {
                total: users.length,
                verified: users.filter(u => u.isVerified).length,
                withPostalCode: users.filter(u => u.postalCode).length,
            }

            return new Response(JSON.stringify({ success: true, users, stats }), {
                status: 200,
                headers: { ...cors, 'Content-Type': 'application/json' },
            })
        }

        if (action === 'delete') {
            if (!userId && !targetEmail) {
                throw new Error("Se requiere userId o targetEmail")
            }

            let uid = userId

            if (!uid && targetEmail) {
                const { data: authData } = await adminSupabase.auth.admin.listUsers()
                const found = authData?.users.find(u => u.email?.toLowerCase() === targetEmail.toLowerCase())
                if (found) uid = found.id
            }

            if (uid) {
                // Primero auth: si esto falla no se borra nada (antes se borraba
                // primero `public.users` y un fallo posterior devolvía 500 con la
                // fila ya eliminada). Si después falla el perfil público, el
                // usuario ya no puede iniciar sesión → se responde éxito con aviso.
                const { error: delError } = await adminSupabase.auth.admin.deleteUser(uid)
                if (delError) throw delError
                const { error: pubDelError } = await adminSupabase.from('users').delete().eq('id', uid)
                if (pubDelError) {
                    console.error('[AdminAPI] Usuario eliminado de auth pero no de public.users:', pubDelError.message)
                    return new Response(JSON.stringify({
                        success: true,
                        warning: `Cuenta eliminada, pero el perfil público quedó pendiente de limpieza: ${pubDelError.message}`,
                    }), {
                        status: 200,
                        headers: { ...cors, 'Content-Type': 'application/json' },
                    })
                }
            } else if (targetEmail) {
                const { error: pubDelError } = await adminSupabase
                    .from('users')
                    .delete()
                    .eq('email', targetEmail.toLowerCase())
                if (pubDelError) throw pubDelError
            }

            return new Response(JSON.stringify({ success: true }), {
                status: 200,
                headers: { ...cors, 'Content-Type': 'application/json' },
            })
        }

        throw new Error("Acción no reconocida")

    } catch (error) {
        const err = error as Error
        console.error("[AdminAPI Error]", err.message)
        return new Response(JSON.stringify({ success: false, error: err.message }), {
            status: 500,
            headers: { ...cors, 'Content-Type': 'application/json' },
        })
    }
})
