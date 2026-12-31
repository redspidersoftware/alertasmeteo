/* ── URLs públicas del despliegue ──────────────────────────────────────────
   Fuente única para el Worker y la URL de la app. Se pueden sobrescribir con
   `VITE_WORKER_URL` y `VITE_APP_URL` (p. ej. en previews o staging) sin tocar
   código; por defecto apuntan a producción. */

const withoutTrailingSlash = (value: string): string => value.replace(/\/+$/, '')

export const DEFAULT_WORKER_URL = 'https://aemet-supabase-service.alertasmeteo.workers.dev'
export const DEFAULT_APP_URL = 'https://alertasmeteo.vercel.app'

export const WORKER_BASE_URL = withoutTrailingSlash(
    String(import.meta.env.VITE_WORKER_URL || '').trim() || DEFAULT_WORKER_URL,
)

export const APP_URL = withoutTrailingSlash(
    String(import.meta.env.VITE_APP_URL || '').trim() || DEFAULT_APP_URL,
)

/** Dominio sin esquema para textos legales o de compartir. */
export const APP_DISPLAY_URL = APP_URL.replace(/^https?:\/\//, '')
