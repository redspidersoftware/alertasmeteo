import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsFor, timingSafeEqual } from '../_shared/cors.ts'
import { deleteAccount } from '../_shared/delete-account.ts'
import { HttpError, toHttpError } from '../_shared/errors.ts'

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
            throw new HttpError("Email and token are required", 400)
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

        // Borrado unificado en _shared/delete-account.ts, igual que
        // admin-api y delete-user (perfil primero → Auth, que es lo que
        // exige la FK de public.users.id hacia auth.users)
        const result = await deleteAccount(adminSupabase, { email })
        if (result.deletedAuth) {
            console.log(`[DirectUnsubscribe] Deleted auth user: ${email}`)
        } else {
            console.log(`[DirectUnsubscribe] Deleted public user (no auth match): ${email}`)
        }
        if (result.warning) console.warn(`[DirectUnsubscribe] ${result.warning}`)

        return new Response(JSON.stringify({
            success: true,
            ...(result.warning ? { warning: result.warning } : {}),
        }), {
            status: 200,
            headers: { ...cors, 'Content-Type': 'application/json' },
        })

    } catch (error) {
        // Nunca `err.message` en crudo: el detalle se queda en el log
        const err = toHttpError(error, 'DirectUnsubscribe')
        return new Response(JSON.stringify({ success: false, error: err.message }), {
            status: err.status,
            headers: { ...cors, 'Content-Type': 'application/json' },
        })
    }
})
