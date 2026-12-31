/* ── Lector/escritor de `app_config` (clave/valor) compartido ──
   (mejora «código repetido» de la revisión integral: idéntico en
   admin-auth y delete-user).

   `app_config` está protegido por RLS: solo lo toca el Service Role, que
   es el cliente que se pasa aquí. Si una lectura falla se devuelve cadena
   vacía y si una escritura falla se registra en el log — nunca rompemos
   la función por un problema de la BD. */

import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.95.3'

export type Admin = SupabaseClient

/** Valor de una clave de `app_config`; `''` si no existe o no se puede leer. */
export async function cfgGet(admin: Admin, key: string): Promise<string> {
    try {
        const { data } = await admin.from('app_config').select('value').eq('key', key).maybeSingle()
        const v = (data as { value?: unknown } | null)?.value
        if (v === null || v === undefined) return ''
        return String(v).replace(/^"|"$/g, '')
    } catch { return '' }
}

/** Guarda (o sobrescribe) una clave de `app_config`. */
export async function cfgSet(admin: Admin, key: string, value: string, description?: string): Promise<void> {
    try {
        const row: Record<string, unknown> = { key, value }
        if (description) row.description = description
        await admin.from('app_config').upsert(row, { onConflict: 'key' })
    } catch (e) {
        console.error(`[app_config] No se pudo guardar ${key}:`, e)
    }
}
