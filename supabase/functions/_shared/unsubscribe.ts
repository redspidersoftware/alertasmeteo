/* ── Tokens de baja de correo (HMAC-SHA256 con caducidad) ──
   Compartido por send-confirmation (genera) y direct-unsubscribe (verifica).
   Formato nuevo: `<hex>.<exp>` con firma de "<email>|<exp>" y 90 días de
   validez. Los enlaces antiguos sin caducidad se aceptan solo hasta
   LEGACY_ACCEPT_UNTIL para no romper correos ya enviados. */

export const UNSUB_TTL_SECONDS = 90 * 24 * 60 * 60
export const LEGACY_ACCEPT_UNTIL = Date.parse('2027-03-21T00:00:00Z')

const encoder = new TextEncoder()

function hmacKey(secret: string): Promise<CryptoKey> {
    return crypto.subtle.importKey(
        'raw',
        encoder.encode(secret),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign'],
    )
}

async function hmacHex(key: CryptoKey, message: string): Promise<string> {
    const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(message))
    return Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, '0')).join('')
}

/** Genera un token `<hex>.<exp>` firmado para el email indicado. */
export async function generateUnsubscribeToken(email: string, secret: string): Promise<string> {
    const exp = Math.floor(Date.now() / 1000) + UNSUB_TTL_SECONDS
    const key = await hmacKey(secret)
    const hex = await hmacHex(key, `${email.toLowerCase().trim()}|${exp}`)
    return `${hex}.${exp}`
}

/** Comprueba la firma y caducidad del token (incluye compatibilidad legada). */
export async function verifyUnsubscribeToken(
    email: string,
    token: string,
    secret: string,
    legacyAcceptUntil: number = LEGACY_ACCEPT_UNTIL,
    nowMs: number = Date.now(),
): Promise<boolean> {
    if (!secret || !email || !token) return false
    const key = await hmacKey(secret)
    const norm = email.toLowerCase().trim()

    // Formato nuevo `<hex>.<exp>`: firma de "email|exp" y caducidad.
    const dot = token.lastIndexOf('.')
    if (dot !== -1) {
        const exp = Number(token.slice(dot + 1))
        if (!Number.isFinite(exp) || exp * 1000 < nowMs) return false
        const expected = await hmacHex(key, `${norm}|${exp}`)
        return timingSafeEqual(expected, token.slice(0, dot))
    }

    // Formato antiguo sin caducidad (solo hasta la fecha límite).
    if (nowMs > legacyAcceptUntil) return false
    const expected = await hmacHex(key, norm)
    return timingSafeEqual(expected, token)
}

function timingSafeEqual(a: string, b: string): boolean {
    if (a.length !== b.length) return false
    let result = 0
    for (let i = 0; i < a.length; i++) result |= a.charCodeAt(i) ^ b.charCodeAt(i)
    return result === 0
}
