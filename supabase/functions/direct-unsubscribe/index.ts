import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsFor, timingSafeEqual } from '../_shared/cors.ts'

const UNSUBSCRIBE_SECRET = Deno.env.get('UNSUBSCRIBE_SECRET')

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
