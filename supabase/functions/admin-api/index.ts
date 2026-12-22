import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsFor } from '../_shared/cors.ts'
import { verifyToken } from '../_shared/admin-token.ts'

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
