/* ── Orígenes y URLs de producción compartidos por las Edge Functions ──
   Fuente única en este despliegue: evita repetir el dominio de la app y la
   URL del Worker en cors, admin-worker y send-confirmation. Se pueden
   sobrescribir con las variables de entorno `APP_URL` y `WORKER_URL`
   (sin barra final). */

export const DEFAULT_APP_URL = 'https://alertasmeteo.vercel.app'
export const DEFAULT_WORKER_URL = 'https://aemet-supabase-service.alertasmeteo.workers.dev'

export const ALLOWED_ORIGINS = new Set([
    DEFAULT_APP_URL,
    'https://www.alertasmeteo.vercel.app',
    DEFAULT_WORKER_URL,
    'http://localhost:5173',
    'http://127.0.0.1:5173',
])

const withoutTrailingSlash = (value: string): string => value.replace(/\/+$/, '')

/** URL pública de la app (variable `APP_URL`, por defecto producción). */
export function resolveAppUrl(): string {
    return withoutTrailingSlash(Deno.env.get('APP_URL') || DEFAULT_APP_URL)
}

/** URL del Worker (variable `WORKER_URL`, por defecto producción). */
export function resolveWorkerUrl(): string {
    return withoutTrailingSlash(Deno.env.get('WORKER_URL') || DEFAULT_WORKER_URL)
}
