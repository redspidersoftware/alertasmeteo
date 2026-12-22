/* ── Borrado de cuenta: una sola implementación ──
   (mejora «3 implementaciones del borrado de cuenta» de la revisión
   integral). Antes había tres órdenes distintas:

   - `delete-user`: borraba `public.users` y después `auth.users`.
   - `direct-unsubscribe`: igual que la anterior.
   - `admin-api action=delete`: al revés (auth primero) → con la FK real
     de producción esto fallaba siempre con 23503 «Database error
     deleting user».

   ORDEN OBLIGATORIO: **perfil primero, Auth después**.
   `public.users.id` tiene clave foránea hacia `auth.users.id` SIN
   `ON DELETE CASCADE` (ver `supabase_schema.sql`): mientras exista la
   fila del perfil, GoTrue no deja borrar el usuario de Auth. Comprobado
   en producción el 2026-12-22 (23503 al revés, 200 con este orden).

   Garantías:
   1. Si falla el perfil → no se borró nada (error limpio).
   2. Si falla Auth después → se restaura el perfil capturado para no
      dejar la cuenta a medias, y el error sube (500 genérico).
   3. Borrar una cuenta que ya no existe en Auth no es error (404 → éxito).

   El `admin` que se pasa es siempre Service Role (RLS no aplica). */

import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { HttpError } from './errors.ts'

export interface DeleteAccountResult {
    /** true si la cuenta ya no existe en `auth.users` (o no existía). */
    deletedAuth: boolean
    /** true si no queda fila en `public.users`. */
    deletedProfile: boolean
    /** Aviso no fatal (p. ej. no se pudo restaurar algo). */
    warning?: string
}

/** Error de Auth que significa «ya no existe» (no es un fallo). */
function isNotFound(error: { message: string; status?: number }): boolean {
    return error.status === 404 || /not found/i.test(error.message)
}

export async function deleteAccount(
    admin: SupabaseClient,
    opts: { uid?: string; email?: string },
): Promise<DeleteAccountResult> {
    let uid = opts.uid
    const email = opts.email?.toLowerCase().trim()

    if (!uid && !email) {
        throw new HttpError('Falta el identificador de la cuenta (uid o email)', 400)
    }

    // Sin uid: resolverlo por email (como hacían admin-api y direct-unsubscribe)
    if (!uid && email) {
        const { data, error } = await admin.auth.admin.listUsers()
        if (error) throw error
        uid = data?.users.find(u => u.email?.toLowerCase() === email)?.id
    }

    // Captura del perfil por si hay que restaurarlo si falla Auth
    let profileRow: Record<string, unknown> | null = null
    if (uid) {
        try {
            const { data } = await admin.from('users').select('*').eq('id', uid).maybeSingle()
            profileRow = (data as Record<string, unknown> | null) ?? null
        } catch { /* sin captura no hay restauración; se continúa igual */ }
    }

    // 1) Perfil público primero (la FK lo exige; si falla, nada borrado aún)
    const profileQuery = uid
        ? admin.from('users').delete().eq('id', uid)
        : admin.from('users').delete().eq('email', String(email))
    const { error: pubDelError } = await profileQuery
    if (pubDelError) throw pubDelError

    // 2) Auth después
    let deletedAuth = false
    if (uid) {
        const { error: delError } = await admin.auth.admin.deleteUser(uid)
        if (delError && !isNotFound(delError)) {
            // Restaurar el perfil para no dejar la cuenta a medias
            let restored = false
            if (profileRow) {
                try {
                    const { error: insError } = await admin.from('users').insert(profileRow)
                    restored = !insError
                } catch { restored = false }
            }
            if (!restored && profileRow) {
                console.error('[DeleteAccount] Perfil no restaurado tras fallar el borrado en auth:', delError.message)
            }
            throw delError
        }
        deletedAuth = true
    }

    return { deletedAuth, deletedProfile: true }
}
