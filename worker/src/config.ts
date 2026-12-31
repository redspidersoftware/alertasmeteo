/* ── Configuración persistente (app_config) y robustez del cron ───────────
   · Lock con TTL en app_config: si una ejecución sigue en marcha, la
     siguiente no se solapa (y si el Worker muere, el lock expira solo).
   · Contador de fallos consecutivos por tarea: al recuperarse se resetea;
     a los 3 fallos seguidos se avisa por Telegram (fallback email) y
     después cada 12 (≈1 h con cron de 5 min) mientras persista.
   Extraído de src/index.ts; `recordCronResult`/`notifyCronFailure` (en
   index) usan estas claves. Ver ROADMAP «Mantenimiento y estructura». */

import type { SupabaseClient } from '@supabase/supabase-js';
import { log } from './log';
import { errMsg } from './errors';

export type SupabaseRT = SupabaseClient<any, 'public', 'public', any, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- esquema sin tipos: `any` es lo que hace compatible cualquier cliente createClient()

export const ALERTS_LOCK_KEY = 'alerts_check_lock_until';
export const ALERTS_FAILS_KEY = 'alerts_check_fail_count';
export const DAILY_FAILS_KEY = 'daily_forecast_fail_count';
export const DAILY_SUMMARY_FAILS_KEY = 'daily_summary_fail_count';
export const ALERTS_LOCK_TTL_MS = 10 * 60 * 1000; // 10 min: lock autoliberable
export const FAIL_ALERT_THRESHOLD = 3;            // primer aviso a los 3 fallos seguidos
export const FAIL_ALERT_EVERY = 12;               // y después cada 12 fallos

/** Lee un valor de app_config. `null` = error de consulta; `''` = sin fila. */
export async function cfgGet(supabase: SupabaseRT, key: string): Promise<string | null> {
    try {
        const { data, error } = await supabase.from('app_config').select('value').eq('key', key).maybeSingle();
        if (error) return null; // null = error de consulta (no confundir con "sin fila")
        const v = (data as { value?: unknown } | null)?.value;
        if (v === null || v === undefined) return '';
        return String(v).replace(/^"|"$/g, '');
    } catch { return null; }
}

/** Escribe (o sobrescribe) un valor en app_config. */
export async function cfgSet(supabase: SupabaseRT, key: string, value: string, description?: string): Promise<boolean> {
    try {
        const row: Record<string, unknown> = { key, value };
        if (description) row.description = description;
        const { error } = await supabase.from('app_config').upsert(row, { onConflict: 'key' });
        if (error) { log.warn('config', 'upsert failed', { key, error: error.message }); return false; }
        return true;
    } catch (e) {
        log.warn('config', 'upsert error', { key, error: errMsg(e) });
        return false;
    }
}

/** Borra una o varias claves de app_config (p. ej. contadores ya resueltos). */
export async function cfgDelete(supabase: SupabaseRT, keys: string[]): Promise<boolean> {
    if (keys.length === 0) return true;
    try {
        const { error } = await supabase.from('app_config').delete().in('key', keys);
        if (error) { log.warn('config', 'delete failed', { keys, error: error.message }); return false; }
        return true;
    } catch (e) {
        log.warn('config', 'delete error', { keys, error: errMsg(e) });
        return false;
    }
}

/* ── Claves de rate-limit y su limpieza ──────────────────────────────────
   Los contadores por IP/usuario viven en app_config y antes se acumulaban
   para siempre. El cron llama a `purgeExpiredRateLimitKeys`: solo consulta
   las filas con estos prefijos y borra las que ya caducaron. */
export const RATE_LIMIT_KEY_PREFIXES = [
    'login_fails_user_',
    'login_fails_ip_',
    'push_req_ip_',
    'pred_req_ip_',
    'sendmail_req_ip_',
    'deluser_fails_',
    'deluser_lock_',
] as const;

export const RATE_LIMIT_GRACE_MS = 60 * 60 * 1000; // margen tras caducar antes de borrar
const LOGIN_ATTEMPT_TTL_MS = RATE_LIMIT_GRACE_MS;

export function isRateLimitKey(key: string): boolean {
    return RATE_LIMIT_KEY_PREFIXES.some(prefix => key.startsWith(prefix));
}

/** ¿La fila de rate-limit ya no hace falta? `nowMs` inyectable para tests. */
export function isExpiredRateLimitKey(key: string, value: string, nowMs: number = Date.now()): boolean {
    const raw = String(value ?? '').replace(/^"|"$/g, '');
    if (key.startsWith('login_fails_user_') || key.startsWith('login_fails_ip_')) {
        const [countStr, untilStr, lastStr] = raw.split('.');
        const count = parseInt(countStr ?? '0', 10) || 0;
        const until = parseInt(untilStr ?? '0', 10) || 0;
        const last = parseInt(lastStr ?? '0', 10) || 0;
        if (count <= 0) return true; // fila reseteada
        if (until > 0) return until + RATE_LIMIT_GRACE_MS < nowMs; // bloqueo ya vencido
        if (last > 0) return last + LOGIN_ATTEMPT_TTL_MS < nowMs;
        return true; // formato legado sin fecha: se limpia en la primera pasada
    }
    if (key.startsWith('deluser_lock_')) {
        const until = parseInt(raw, 10) || 0;
        return until > 0 && until + RATE_LIMIT_GRACE_MS < nowMs;
    }
    // Ventanas `n:inicioMs` (deluser_fails, push/pred/sendmail_req_ip)
    const start = parseInt(raw.split(':')[1] ?? '0', 10) || 0;
    if (start <= 0) return true;
    return start + RATE_LIMIT_GRACE_MS < nowMs;
}

export interface PurgeResult { scanned: number; deleted: number; error?: string }

/** Borra las claves de rate-limit caducadas de app_config. */
export async function purgeExpiredRateLimitKeys(supabase: SupabaseRT, nowMs: number = Date.now()): Promise<PurgeResult> {
    try {
        const filter = RATE_LIMIT_KEY_PREFIXES.map(prefix => `key.like.${prefix}%`).join(',');
        const { data, error } = await supabase.from('app_config').select('key, value').or(filter);
        if (error) {
            log.warn('config', 'rate-limit scan failed', { error: error.message });
            return { scanned: 0, deleted: 0, error: error.message };
        }
        const rows = (data ?? []) as Array<{ key?: unknown; value?: unknown }>;
        const stale = rows
            .filter(row => typeof row.key === 'string' && isRateLimitKey(row.key) && isExpiredRateLimitKey(row.key, String(row.value ?? ''), nowMs))
            .map(row => row.key as string);
        if (stale.length === 0) return { scanned: rows.length, deleted: 0 };
        const { error: delError } = await supabase.from('app_config').delete().in('key', stale);
        if (delError) {
            log.warn('config', 'rate-limit delete failed', { error: delError.message, count: stale.length });
            return { scanned: rows.length, deleted: 0, error: delError.message };
        }
        return { scanned: rows.length, deleted: stale.length };
    } catch (e) {
        const message = errMsg(e);
        log.warn('config', 'rate-limit purge error', { error: message });
        return { scanned: 0, deleted: 0, error: message };
    }
}

/* ── Lecturas acotadas de app_config ─────────────────────────────────────
   /api/config y el cron leían TODA la tabla (`select('key, value')`). Ahora
   el dashboard excluye las claves de rate-limit y el cron pide solo las suyas. */
export const CRON_CONFIG_KEYS = [
    'aemet_check_interval_minutes',
    'last_alerts_check_time',
    'daily_forecast_time',
    'last_daily_sent_id',
] as const;

export interface CronConfigResult {
    ok: boolean;
    config: Record<string, string>;
}

export async function readCronConfig(supabase: SupabaseRT): Promise<CronConfigResult> {
    try {
        const { data, error } = await supabase.from('app_config').select('key, value').in('key', [...CRON_CONFIG_KEYS]);
        if (error) return { ok: false, config: {} };
        const config: Record<string, string> = {};
        for (const row of (data ?? []) as Array<{ key?: unknown; value?: unknown }>) {
            if (typeof row.key !== 'string') continue;
            config[row.key] = String(row.value ?? '').replace(/^"|"$/g, '');
        }
        return { ok: true, config };
    } catch (e) {
        log.warn('config', 'cron config read error', { error: errMsg(e) });
        return { ok: false, config: {} };
    }
}

/** Configuración editable del panel sin las claves efímeras de rate-limit. */
export async function listDashboardConfig(supabase: SupabaseRT): Promise<{ data: Array<{ key: string; value: string }> | null; error: { message: string } | null }> {
    try {
        let query = supabase.from('app_config').select('key, value');
        for (const prefix of RATE_LIMIT_KEY_PREFIXES) {
            query = query.not('key', 'like', `${prefix}%`);
        }
        const { data, error } = await query;
        if (error) return { data: null, error };
        return { data: (data ?? []) as Array<{ key: string; value: string }>, error: null };
    } catch (e) {
        return { data: null, error: { message: errMsg(e) } };
    }
}
