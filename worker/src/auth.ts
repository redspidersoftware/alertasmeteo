/* ── Seguridad del Worker: CORS, sesiones, contrasena y rate-limit ──────
   Extraido de src/index.ts. Ver ROADMAP «Mantenimiento y estructura».
   */

import type { Env } from './env';
import { createClient } from '@supabase/supabase-js';
import { log } from './log';
import { cfgGet, cfgSet } from './config';
import type { SupabaseRT } from './config';

/* ══ Seguridad del Worker ══════════════════════════════════════════
   · CORS con lista blanca: solo la app, el propio Worker y localhost
     (antes se reflejaba cualquier Origin con credenciales).
   · Sesión con caducidad (12 h) y revocación global por logout.
   · Contraseña del dashboard guardada como hash HMAC con salt (auto-
     migración desde el valor en claro en el primer login).
   · Rate-limit de login persistente en app_config (por usuario y por IP).
   ─────────────────────────────────────────────────────────────────── */

export const WORKER_ORIGIN = 'https://aemet-supabase-service.alertasmeteo.workers.dev';
export const ALLOWED_ORIGINS = new Set([
    'https://alertasmeteo.vercel.app',
    'https://www.alertasmeteo.vercel.app',
    WORKER_ORIGIN,
    'http://localhost:5173',
    'http://127.0.0.1:5173',
]);

export function isAllowedOrigin(origin: string, env?: Env): boolean {
    if (ALLOWED_ORIGINS.has(origin)) return true;
    const extra = (env?.CORS_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
    return extra.includes(origin);
}

/** Cabeceras CORS: solo se refleja el Origin si está en la lista blanca. */
export function corsHeadersFor(request: Request, env?: Env): Record<string, string> {
    const headers: Record<string, string> = {
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, Cookie',
        'Access-Control-Max-Age': '86400',
        'Vary': 'Origin',
    };
    const reqOrigin = request.headers.get('Origin');
    if (reqOrigin && isAllowedOrigin(reqOrigin, env)) {
        headers['Access-Control-Allow-Origin'] = reqOrigin;
        headers['Access-Control-Allow-Credentials'] = 'true';
    }
    return headers;
}

/** El secret es obligatorio: sin él no se firma ni se verifica ninguna sesión. */
export function requireSessionSecret(env: Env): string {
    const s = env.SESSION_SECRET;
    if (!s || s === 'default-secret-change-me') {
        throw new Error('SESSION_SECRET no está configurado en los secrets del Worker (npx wrangler secret put SESSION_SECRET)');
    }
    return s;
}

/** Comparación de cadenas en tiempo constante (no filtra la longitud ni el fallo por tiempo). */
export function timingSafeEqualStr(a: string, b: string): boolean {
    const ab = new TextEncoder().encode(a);
    const bb = new TextEncoder().encode(b);
    const len = Math.max(ab.length, bb.length, 1);
    let diff = ab.length === bb.length ? 0 : 1;
    for (let i = 0; i < len; i++) diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
    return diff === 0;
}

export function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

/* ── Sesión: token firmado con caducidad y revocación ── */
export const SESSION_TTL_SECONDS = 12 * 60 * 60; // 12 h (antes: eterno)
export const SESSION_NOT_BEFORE_KEY = 'dashboard_session_not_before';

async function hmacBase64(secret: string, message: string): Promise<string> {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
    return btoa(String.fromCharCode(...new Uint8Array(sig)));
}

/** Token = firma(base64).iat.exp — la firma cubre usuario y ambas fechas. */
export async function createSessionToken(username: string, secret: string): Promise<{ token: string; expiresAt: number }> {
    const iat = Math.floor(Date.now() / 1000);
    const exp = iat + SESSION_TTL_SECONDS;
    const sig = await hmacBase64(secret, `${username}:${iat}:${exp}`);
    return { token: `${sig}.${iat}.${exp}`, expiresAt: exp };
}

export type SessionCheck = { ok: boolean; reason?: string };

export async function verifySessionToken(sessionToken: string, env: Env): Promise<SessionCheck> {
    const colonIdx = sessionToken.indexOf(':');
    if (colonIdx === -1) return { ok: false, reason: 'formato' };
    const user = sessionToken.substring(0, colonIdx);
    const parts = sessionToken.substring(colonIdx + 1).split('.');
    if (parts.length !== 3) return { ok: false, reason: 'token antiguo o inválido' };
    const sig = parts[0] ?? '';
    const iat = parseInt(parts[1] ?? '', 10);
    const exp = parseInt(parts[2] ?? '', 10);
    if (!Number.isFinite(iat) || !Number.isFinite(exp)) return { ok: false, reason: 'fechas inválidas' };
    if (exp <= Math.floor(Date.now() / 1000)) return { ok: false, reason: 'caducado' };

    const expected = await hmacBase64(requireSessionSecret(env), `${user}:${iat}:${exp}`);
    if (!timingSafeEqualStr(expected, sig)) return { ok: false, reason: 'firma inválida' };

    // Revocación global (logout): tokens emitidos antes de esa fecha no valen.
    try {
        const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
        const raw = await cfgGet(supabase, SESSION_NOT_BEFORE_KEY);
        const notBefore = parseInt(raw || '0', 10) || 0;
        if (iat < notBefore) return { ok: false, reason: 'revocado por logout' };
    } catch {
        // Sin Supabase no podemos revocar; la firma y la caducidad siguen vigentes.
    }
    return { ok: true };
}

/* ── Contraseña del dashboard: hash con salt (se auto-migra desde claro) ── */
export const PASS_HASH_PREFIX = 'hmac-sha256$';

export async function hashPassword(password: string, secret: string): Promise<string> {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const saltB64 = btoa(String.fromCharCode(...salt));
    const mac = await hmacBase64(secret, `v1:${saltB64}:${password}`);
    return `${PASS_HASH_PREFIX}${saltB64}$${mac}`;
}

export async function verifyPassword(password: string, stored: string, secret: string): Promise<boolean> {
    if (stored.startsWith(PASS_HASH_PREFIX)) {
        const [, saltB64, mac] = stored.split('$');
        if (!saltB64 || !mac) return false;
        const candidate = await hmacBase64(secret, `v1:${saltB64}:${password}`);
        return timingSafeEqualStr(candidate, mac);
    }
    // Valor legado en claro: comparación en tiempo constante (se migrará tras el login).
    return timingSafeEqualStr(password, stored);
}

/* ── Rate-limit de login persistente (por usuario y por IP) ── */
export const LOGIN_FAIL_USER_PREFIX = 'login_fails_user_';
export const LOGIN_FAIL_IP_PREFIX = 'login_fails_ip_';
export const LOGIN_MAX_USER_FAILS = 5;
export const LOGIN_MAX_IP_FAILS = 20;
const LOGIN_LOCK_MS = 15 * 60 * 1000; // 15 min de bloqueo
export const LOGIN_FAIL_DELAY_MS = 400;      // retardo en cada fallo (fuerza bruta)

/** Minutos restantes de bloqueo (0 = sin bloqueo). Sin fila o sin BD → sin bloqueo. */
export async function loginLockMinutes(supabase: SupabaseRT, keys: string[]): Promise<number> {
    let maxRemaining = 0;
    for (const key of keys) {
        const raw = await cfgGet(supabase, key);
        if (!raw) continue;
        const until = parseInt(raw.split('.')[1] || '0', 10) || 0;
        const remaining = until - Date.now();
        if (remaining > 0) maxRemaining = Math.max(maxRemaining, Math.ceil(remaining / 60000));
    }
    return maxRemaining;
}

export async function registerLoginFailure(supabase: SupabaseRT, key: string, maxFails: number): Promise<void> {
    const raw = await cfgGet(supabase, key);
    const parts = (raw || '0.0').split('.');
    const count = (parseInt(parts[0] ?? '0', 10) || 0) + 1;
    const alreadyLocked = parseInt(parts[1] ?? '0', 10) || 0;
    const until = count >= maxFails ? Date.now() + LOGIN_LOCK_MS : alreadyLocked;
    await cfgSet(supabase, key, `${count}.${until}`, 'Intentos fallidos de login; se bloquea al llegar al máximo');
    log.warn('auth', 'login attempt failed', { target: key, count, locked: until > Date.now() });
}

export async function clearLoginFailures(supabase: SupabaseRT, keys: string[]): Promise<void> {
    for (const key of keys) {
        await cfgSet(supabase, key, '0.0', 'Intentos fallidos de login; se bloquea al llegar al máximo');
    }
}

/* ── Rate-limit genérico por ventana (mismo esquema que el login) ──
   Valor en app_config: `${contador}:${inicioVentanaMs}`. Devuelve los
   segundos a esperar (0 = petición permitida). Se usa en las rutas
   públicas que no tienen sesión (push, predicción nacional). */
export const RATE_LIMIT_WINDOW_MS = 60 * 1000;

export async function rateLimitHit(
    supabase: SupabaseRT,
    key: string,
    max: number,
    windowMs: number = RATE_LIMIT_WINDOW_MS,
): Promise<number> {
    const raw = await cfgGet(supabase, key);
    const [countStr, startStr] = (raw || '0:0').split(':');
    let count = parseInt(countStr ?? '0', 10) || 0;
    let start = parseInt(startStr ?? '0', 10) || 0;
    if (!start || Date.now() - start > windowMs) {
        count = 0;
        start = Date.now();
    }
    count += 1;
    await cfgSet(supabase, key, `${count}:${start}`, 'Contador de peticiones de una ruta pública (n:inicio de ventana en ms)');
    if (count <= max) return 0;
    return Math.ceil((start + windowMs - Date.now()) / 1000);
}
