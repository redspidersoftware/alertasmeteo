/* ── Token del panel: verificación + revocación global ──
   (mejora «código repetido 4 veces» de la revisión integral: este bloque
   era idéntico línea por línea en admin-api y admin-worker).

   El token tiene la forma `<expiresAt>.<hmac>` con caducidad fija de 12 h
   (lo emite admin-auth). La revocación funciona así: «Salir» del panel
   escribe `admin_token_not_before` en `app_config` y aquí se rechaza
   cualquier token emitido antes de esa fecha (lectura cacheada 30 s). */

import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { timingSafeEqual } from './cors.ts'

const ADMIN_TOKEN_SECRET = Deno.env.get('ADMIN_TOKEN_SECRET')
const ADMIN_USERNAME = Deno.env.get('ADMIN_USERNAME')

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000 // caducidad fija con la que emite el token admin-auth
let notBeforeCache: { value: number; at: number } | null = null

/** Revocación global: el logout del panel escribe `admin_token_not_before`. */
export async function getTokenNotBefore(admin: SupabaseClient): Promise<number> {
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

export async function verifyToken(token: string, admin: SupabaseClient): Promise<boolean> {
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
