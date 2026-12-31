/* ── URLs y orígenes de producción del Worker ─────────────────────────────
   Fuente única para CORS, redirecciones, enlaces de correo, Telegram y push.
   Se pueden sobrescribir con las variables de entorno `APP_URL` (frontend) y
   `WORKER_URL` (este Worker) sin tocar código. `CORS_ORIGINS` sigue admitiendo
   orígenes extra separados por coma. */

import type { Env } from './env';

export const DEFAULT_APP_URL = 'https://alertasmeteo.vercel.app';
export const DEFAULT_WORKER_URL = 'https://aemet-supabase-service.alertasmeteo.workers.dev';
export const WORKER_ORIGIN = DEFAULT_WORKER_URL;

const withoutTrailingSlash = (value: string) => value.replace(/\/+$/, '');

type UrlEnv = Pick<Env, 'APP_URL' | 'WORKER_URL'>;

/** URL pública del frontend (sin barra final). */
export function appUrl(env?: Pick<Env, 'APP_URL'>): string {
    return withoutTrailingSlash(env?.APP_URL || DEFAULT_APP_URL);
}

/** URL pública del frontend sin esquema, para textos planos. */
export function appDisplayUrl(env?: Pick<Env, 'APP_URL'>): string {
    return appUrl(env).replace(/^https?:\/\//, '');
}

/** URL pública del Worker (sin barra final). */
export function workerUrl(env?: Pick<Env, 'WORKER_URL'>): string {
    return withoutTrailingSlash(env?.WORKER_URL || DEFAULT_WORKER_URL);
}

/** Lista blanca de orígenes CORS (base + variables de entorno). */
export function allowedOrigins(env?: UrlEnv & Pick<Env, 'CORS_ORIGINS'>): Set<string> {
    const origins = new Set([
        DEFAULT_APP_URL,
        'https://www.alertasmeteo.vercel.app',
        DEFAULT_WORKER_URL,
        'http://localhost:5173',
        'http://127.0.0.1:5173',
    ]);
    if (env?.APP_URL) origins.add(appUrl(env));
    if (env?.WORKER_URL) origins.add(workerUrl(env));
    for (const extra of (env?.CORS_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean)) {
        origins.add(extra);
    }
    return origins;
}

export function isAllowedOrigin(origin: string, env?: UrlEnv & Pick<Env, 'CORS_ORIGINS'>): boolean {
    return allowedOrigins(env).has(origin);
}

/** Set base exportado (compatibilidad con imports anteriores). */
export const ALLOWED_ORIGINS = allowedOrigins();
