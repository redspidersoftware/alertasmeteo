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

export type SupabaseRT = SupabaseClient<any, 'public', 'public', any, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- esquema sin tipos: `any` es lo que hace compatible cualquier cliente createClient()

export const ALERTS_LOCK_KEY = 'alerts_check_lock_until';
export const ALERTS_FAILS_KEY = 'alerts_check_fail_count';
export const DAILY_FAILS_KEY = 'daily_forecast_fail_count';
export const DAILY_SUMMARY_FAILS_KEY = 'daily_summary_fail_count';
export const TWITTER_FAILS_KEY = 'twitter_fail_count';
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
        log.warn('config', 'upsert error', { key, error: e?.message });
        return false;
    }
}
