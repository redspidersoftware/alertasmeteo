/* ── CORS con lista blanca compartido por TODAS las Edge Functions ──
   (mejora «código repetido 4 veces» de la revisión integral: este bloque
   estaba copiado en admin-auth, admin-api, admin-worker, delete-user,
   send-confirmation y direct-unsubscribe).

   Solo se acepta la app publicada, localhost en desarrollo y los orígenes
   extra declarados en la variable de entorno `CORS_ORIGINS` (separados por
   coma). Si el origen no está en la lista blanca no se emite la cabecera
   `Access-Control-Allow-Origin`, así que el navegador bloquea la respuesta
   para ese sitio. */

import { ALLOWED_ORIGINS, resolveAppUrl } from './origins.ts'

export { ALLOWED_ORIGINS }

/** Cabeceras CORS para la respuesta: refleja el origen si está permitido. */
export function corsFor(req: Request): Record<string, string> {
    const headers: Record<string, string> = {
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Vary': 'Origin',
    }
    const origin = req.headers.get('Origin') || ''
    const extra = [
        resolveAppUrl(),
        ...(Deno.env.get('CORS_ORIGINS') || '').split(',').map(s => s.trim()).filter(Boolean),
    ]
    if (origin && (ALLOWED_ORIGINS.has(origin) || extra.includes(origin))) {
        headers['Access-Control-Allow-Origin'] = origin
    }
    return headers
}

/** Comparación a tiempo constante: no deja adivinar la cadena por el tiempo. */
export function timingSafeEqual(a: string, b: string): boolean {
    if (a.length !== b.length) return false
    let result = 0
    for (let i = 0; i < a.length; i++) {
        result |= a.charCodeAt(i) ^ b.charCodeAt(i)
    }
    return result === 0
}
