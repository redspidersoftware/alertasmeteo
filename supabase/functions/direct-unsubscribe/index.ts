import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const UNSUBSCRIBE_SECRET = Deno.env.get('UNSUBSCRIBE_SECRET')

/* ── CORS con lista blanca (deuda técnica: antes `*`): solo la app, localhost
   y los orígenes extra declarados en `CORS_ORIGINS` (separados por coma). */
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

/* Los enlaces ANTIGUOS (sin caducidad, formato `<hex>` puro) se aceptan solo
   hasta esta fecha: quien recibió un correo antes del 2026-12-20 tiene margen
   para darse de baja, pero el enlace no vale para siempre. Después → 401. */
const LEGACY_ACCEPT_UNTIL = Date.parse('2027-03-21T00:00:00Z')

async function verifyToken(email: string, token: string): Promise<boolean> {
    if (!UNSUBSCRIBE_SECRET) return false
    const key = await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(UNSUBSCRIBE_SECRET),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"]
    )
    const norm = email.toLowerCase().trim()
    const sign = async (msg: string): Promise<string> => {
        const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg))
        return Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, '0')).join('')
    }

    // Formato nuevo (desde 2026-12-20): `<hex>.<exp>` → firma HMAC de
    // "email|exp" y el enlace CADUCA (90 días). Lo generan el Worker
    // (correos de alertas) y send-confirmation (email de confirmación).
    const dot = token.lastIndexOf('.')
    if (dot !== -1) {
        const exp = Number(token.slice(dot + 1))
        if (!Number.isFinite(exp) || exp * 1000 < Date.now()) return false
        return timingSafeEqual(await sign(`${norm}|${exp}`), token.slice(0, dot))
    }

    // Formato antiguo (sin caducidad): solo por compatibilidad con los correos
    // ya enviados y hasta LEGACY_ACCEPT_UNTIL; después se rechaza.
    if (Date.now() > LEGACY_ACCEPT_UNTIL) return false
    return timingSafeEqual(await sign(norm), token)
}

serve(async (req: Request) => {
    const cors = corsFor(req)
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: cors })
    }

    try {
        const { email, token } = await req.json()

        if (!email || !token) {
            throw new Error("Email and token are required")
        }

        const valid = await verifyToken(email, token)
        if (!valid) {
            return new Response(JSON.stringify({ success: false, error: 'Token inválido o caducado.' }), {
                status: 401,
                headers: { ...cors, 'Content-Type': 'application/json' },
            })
        }

        const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
        const supabaseServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

        const adminSupabase = createClient(supabaseUrl, supabaseServiceRoleKey, {
            auth: { autoRefreshToken: false, persistSession: false }
        })

        // Find user by email in auth
        const { data: userData, error: listError } = await adminSupabase.auth.admin.listUsers()
        if (listError) throw listError

        const authUser = userData.users.find(u => u.email?.toLowerCase() === email.toLowerCase().trim())

        if (authUser) {
            // Delete from public.users first
            await adminSupabase.from('users').delete().eq('id', authUser.id)
            // Delete from auth.users
            const { error: delError } = await adminSupabase.auth.admin.deleteUser(authUser.id)
            if (delError) throw delError
            console.log(`[DirectUnsubscribe] Deleted auth user: ${email}`)
        } else {
            // Maybe only exists in public.users
            const { error: pubDelError } = await adminSupabase
                .from('users')
                .delete()
                .eq('email', email.toLowerCase().trim())
            if (pubDelError) throw pubDelError
            console.log(`[DirectUnsubscribe] Deleted public user (no auth match): ${email}`)
        }

        return new Response(JSON.stringify({ success: true }), {
            status: 200,
            headers: { ...cors, 'Content-Type': 'application/json' },
        })

    } catch (error) {
        // Sin err.message en la respuesta (puede filtrar internals de Supabase)
        console.error("[DirectUnsubscribe Error]", error instanceof Error ? error.message : error)
        return new Response(JSON.stringify({ success: false, error: 'Error interno al procesar la baja.' }), {
            status: 500,
            headers: { ...cors, 'Content-Type': 'application/json' },
        })
    }
})
