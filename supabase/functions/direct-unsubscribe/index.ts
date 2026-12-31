import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.95.3'
import { corsFor } from '../_shared/cors.ts'
import { deleteAccount } from '../_shared/delete-account.ts'
import { HttpError, toHttpError } from '../_shared/errors.ts'
import { verifyUnsubscribeToken } from '../_shared/unsubscribe.ts'

const UNSUBSCRIBE_SECRET = Deno.env.get('UNSUBSCRIBE_SECRET')

/* Los enlaces antiguos (sin caducidad, formato `<hex>` puro) se aceptan solo
   hasta LEGACY_ACCEPT_UNTIL (ver _shared/unsubscribe.ts): quien recibió un
   correo antes del 2026-12-20 tiene margen para darse de baja, pero el enlace
   no vale para siempre. Después → 401. */
function verifyToken(email: string, token: string): Promise<boolean> {
    if (!UNSUBSCRIBE_SECRET) return Promise.resolve(false)
    return verifyUnsubscribeToken(email, token, UNSUBSCRIBE_SECRET)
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
