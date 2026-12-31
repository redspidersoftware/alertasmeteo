import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.95.3'
import { corsFor } from '../_shared/cors.ts'
import { verifyToken } from '../_shared/admin-token.ts'
import { deleteAccount } from '../_shared/delete-account.ts'
import { HttpError, toHttpError } from '../_shared/errors.ts'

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
                throw new HttpError("Se requiere userId o targetEmail", 400)
            }

            // Borrado unificado en _shared/delete-account.ts (perfil primero
            // → Auth: la FK de public.users.id hacia auth.users no tiene
            // CASCADE, al revés GoTrue devuelve 23503)
            const result = await deleteAccount(adminSupabase, { uid: userId, email: targetEmail })

            return new Response(JSON.stringify({
                success: true,
                ...(result.warning ? { warning: result.warning } : {}),
            }), {
                status: 200,
                headers: { ...cors, 'Content-Type': 'application/json' },
            })
        }

        throw new HttpError("Acción no reconocida", 400)

    } catch (error) {
        // Nunca `err.message` en crudo: el detalle se queda en el log
        const err = toHttpError(error, 'AdminAPI')
        return new Response(JSON.stringify({ success: false, error: err.message }), {
            status: err.status,
            headers: { ...cors, 'Content-Type': 'application/json' },
        })
    }
})
