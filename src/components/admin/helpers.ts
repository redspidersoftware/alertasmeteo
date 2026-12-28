import type { AuditEntry, PostalMapping, WeatherAlert, ZoneGap } from './types';
import { AEMET_SEV, AEMET_SEV_FALLBACK, ADMIN_HEX } from '../../theme/admin';

/* ══════════════ HELPERS PUROS ══════════════ */

/** Mensaje legible de cualquier error capturado, con fallback si no es `Error`. */
export const errMsg = (err: unknown, fallback: string): string =>
    err instanceof Error ? err.message : fallback;

export const parseV = (v: unknown): Date | null => {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v === 'number') { const d = new Date(v); return isNaN(d.getTime()) ? null : d; }
    const s = String(v).trim();
    if (/^\d{10,}$/.test(s)) { const d = new Date(Number(s)); return isNaN(d.getTime()) ? null : d; }
    // Formato YYYYMMDD (8 dígitos, ej: 20261101)
    const ymd8 = s.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (ymd8) {
        const d = new Date(Date.UTC(Number(ymd8[1]), Number(ymd8[2]) - 1, Number(ymd8[3])));
        return isNaN(d.getTime()) ? null : d;
    }
    // Formato español dd/MM/yyyy (opcionalmente con hora) → interpretado en UTC para no desplazar el día
    const dmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[\s,]+(\d{1,2}):(\d{1,2}))?$/);
    if (dmy) {
        const d = new Date(Date.UTC(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]), Number(dmy[4] || 0), Number(dmy[5] || 0)));
        return isNaN(d.getTime()) ? null : d;
    }
    // Formato que contiene fecha ISO (ej: forecast-2026-11-01)
    const isoSub = s.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (isoSub && isNaN(new Date(s).getTime())) {
        const d = new Date(Date.UTC(Number(isoSub[1]), Number(isoSub[2]) - 1, Number(isoSub[3])));
        return isNaN(d.getTime()) ? null : d;
    }
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
};

export const fmtDT = (v: unknown): string => {
    const d = parseV(v);
    return d ? d.toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
};

export const fmtD = (v: unknown): string => {
    const d = parseV(v);
    return d ? d.toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: 'short', year: 'numeric' }) : '—';
};

export const rel = (v: unknown): string => {
    const d = parseV(v);
    if (!d) return '—';
    const s = Math.round((Date.now() - d.getTime()) / 1000);
    const fut = s < 0; const a = Math.abs(s);
    const str = a < 60 ? `${a} s` : a < 3600 ? `${Math.round(a / 60)} min` : a < 86400 ? `${Math.round(a / 3600)} h` : `${Math.round(a / 86400)} d`;
    return fut ? `en ${str}` : `hace ${str}`;
};

export const expiresSoon = (v?: string): boolean => {
    const d = parseV(v);
    return !!d && d.getTime() - Date.now() < 3 * 3600 * 1000;
};

export const parseHours = (raw: string, fallback: number[]): number[] => {
    if (!raw) return fallback;
    try { const p = JSON.parse(raw); if (Array.isArray(p)) return p.map(Number); } catch { /* ignore */ }
    return fallback;
};

export const parseLevels = (raw: string): string[] => {
    if (!raw) return ['red', 'orange'];
    try { const p = JSON.parse(raw); if (Array.isArray(p)) return p.map(String); } catch { /* ignore */ }
    return ['red', 'orange'];
};

export const parseAudit = (raw?: string): AuditEntry[] => {
    if (!raw) return [];
    try { const p = JSON.parse(raw); if (Array.isArray(p)) return p.filter(e => e && typeof e.t === 'string' && typeof e.what === 'string'); } catch { /* ignore */ }
    return [];
};

export const dayKey = (v: string): string => {
    const d = parseV(v);
    if (!d) return '—';
    return new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(d);
};

export const weekStart = (d: Date): Date => {
    const x = new Date(d);
    const dow = (x.getDay() + 6) % 7;
    x.setDate(x.getDate() - dow);
    x.setHours(0, 0, 0, 0);
    return x;
};

export const downloadCsv = (filename: string, rows: (string | number)[][]) => {
    const esc = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = rows.map(r => r.map(esc).join(';')).join('\r\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
};

/* ══════════════ MAPAS DE ESTILO ══════════════ */

// Severidades AEMET: fuente única en src/theme/admin.ts (hex para SVG/mapas).
// Los pares bg/fg son tint sólido + tinta oscura: válidos en claro y oscuro.
export const SEVERITY: Record<string, { bg: string; fg: string; label: string; icon: string }> = Object.fromEntries(
    Object.entries(AEMET_SEV).map(([k, v]) => [k, { bg: v.bg, fg: v.fg, label: v.label, icon: v.icon }]),
);
export const sev = (s: string) => SEVERITY[s] || { bg: AEMET_SEV_FALLBACK.bg, fg: AEMET_SEV_FALLBACK.fg, label: s || 'Info', icon: AEMET_SEV_FALLBACK.icon };

// Severidades de la app (yellow/orange/red) → severidad AEMET, para el preview de destinatarios
const APP_TO_AEMET: Record<string, string> = { red: 'Extreme', orange: 'Severe', yellow: 'Moderate', green: 'Minor' };
export const appSeverityToAemet = (s: string): string => APP_TO_AEMET[s] || s;

// Canales: variables CSS --ch-* (con variante .dark) → se pintan en runtime.
export const CHANNEL: Record<string, { bg: string; fg: string; label: string; icon: string }> = {
    email: { bg: 'var(--ch-email-tint)', fg: 'var(--ch-email-ink)', label: 'Email', icon: 'mail' },
    telegram: { bg: 'var(--ch-telegram-tint)', fg: 'var(--ch-telegram-ink)', label: 'Telegram', icon: 'send' },
    push: { bg: 'var(--ch-push-tint)', fg: 'var(--ch-push-ink)', label: 'Push', icon: 'notifications_active' },
};
export const ch = (t: string) => CHANNEL[t] || { bg: 'var(--neutral-tint)', fg: 'var(--neutral-ink)', label: t || '—', icon: 'apps' };

export { ADMIN_HEX };

/* ══════════════ ERRORES DE EDGE FUNCTIONS (UX) ══════════════ */

/**
 * Convierte el error genérico de `supabase.functions.invoke` ("non-2xx status code")
 * en un mensaje legible, leyendo el body JSON que devuelve la Edge Function
 * ({ success:false, error:'…' }). Detecta además la caducidad de sesión para que
 * el caller pueda cerrar la sesión automáticamente.
 */
export const extractFnError = async (
    response: Response | undefined,
    error: unknown,
): Promise<{ message: string; sessionExpired: boolean }> => {
    // 1) Cuerpo real devuelto por la Edge Function (sin consumir todavía)
    if (response && typeof response.clone === 'function') {
        try {
            const payload = await response.clone().json() as { error?: string; message?: string } | null;
            const msg = String(payload?.error || payload?.message || '').trim();
            if (msg) {
                return { message: msg, sessionExpired: response.status === 401 || /sesi[oó]n/i.test(msg) };
            }
        } catch { /* body no JSON → seguimos con los fallbacks */ }
    }

    // 2) Fallbacks según el tipo de error / estado
    const name = (error as { name?: string } | null)?.name;
    if (name === 'FunctionsFetchError') {
        return { message: 'No se pudo conectar con el servidor. Comprueba tu conexión a internet.', sessionExpired: false };
    }
    if (name === 'FunctionsRelayError') {
        return { message: 'Error del relay de Supabase al llamar a la Edge Function.', sessionExpired: false };
    }
    if (response?.status === 401) {
        return { message: 'Sesión no válida o caducada. Inicia sesión de nuevo.', sessionExpired: true };
    }
    const fallback = (error as Error | null)?.message || 'Error de conexión con el servidor.';
    return { message: fallback, sessionExpired: false };
};

/* ══════════════ NORMALIZACIÓN DE ZONAS (A1 + cobertura) ══════════════ */

/**
 * Normaliza el nombre de una zona AEMET para comparar de forma robusta:
 * minúsculas, sin acentos, sin puntuación extra y con espacios colapsados.
 * Así "Costa - Ampurdán", "costa ampurdan" o "COSTA AMPURDÁN" casan entre sí.
 */
export const normalizeZone = (z: string): string =>
    (z || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();

/** Divide el area_desc de una alerta en zonas normalizadas (ignora "España"). */
export const alertZoneKeys = (areaDesc?: string): string[] =>
    (areaDesc || '')
        .split(';')
        .map(normalizeZone)
        .filter(p => p && p !== 'espana');

/**
 * Detecta zonas de la base que AEMET nunca menciona (huérfanas), comparando
 * de forma insensible a acentos y puntuación. Devuelve las zonas de la base
 * que no casan con ninguna alerta activa.
 */
export const orphanZones = (postal: PostalMapping[], alerts: WeatherAlert[]): string[] => {
    const mentioned = new Set<string>();
    for (const a of alerts) for (const k of alertZoneKeys(a.area_desc)) mentioned.add(k);
    const base = new Set<string>();
    for (const p of postal) {
        const k = normalizeZone(p.aemet_zone_name);
        if (k) base.add(k);
    }
    // Mapea clave normalizada → nombre original para el informe
    const keyToName = new Map<string, string>();
    for (const p of postal) {
        const k = normalizeZone(p.aemet_zone_name);
        if (k && !keyToName.has(k)) keyToName.set(k, p.aemet_zone_name);
    }
    return [...base].filter(k => !mentioned.has(k)).map(k => keyToName.get(k) || k).sort();
};

/* ══════════ BRECHAS PROACTIVAS DE COBERTURA (zonas AEMET sin CP) ══════════ */

/** Ranking de severidad (acepta claves AEMET "Extreme" o de la app "red"). */
const SEV_RANK: Record<string, number> = {
    extreme: 4, red: 4, severe: 3, orange: 3, moderate: 2, yellow: 2, minor: 1, green: 1,
};
export const sevRank = (s?: string): number => SEV_RANK[(s || '').trim().toLowerCase()] ?? 0;

/**
 * Zonas mencionadas por AEMET (alertas activas + archivadas) que NO tienen
 * ningún CP en la base: el problema es proactivo, exista o no alerta vigente.
 * Reutiliza `normalizeZone` para no marcar falsos por acentos o puntuación
 * ("Costa - Ampurdán" y "costa ampurdán" son la misma zona).
 * Orden: con alertas activas primero, luego por severidad y recencia.
 */
export const gapZones = (
    postal: PostalMapping[],
    activeAlerts: WeatherAlert[],
    archivedAlerts: WeatherAlert[],
): ZoneGap[] => {
    const zoneSet = new Set(postal.map(p => normalizeZone(p.aemet_zone_name)).filter(Boolean));
    const gaps = new Map<string, ZoneGap>();
    const lastMs = new Map<string, number>();

    const scan = (alerts: WeatherAlert[], isActive: boolean) => {
        for (const a of alerts) {
            const when = parseV(a.created_at || a.effective);
            const ms = when?.getTime() ?? 0;
            // Una zona cuenta una vez por alerta, aunque aparezca repetida
            const seen = new Set<string>();
            for (const part of (a.area_desc || '').split(';').map(s => s.trim())) {
                const key = normalizeZone(part);
                if (!key || key === 'espana' || zoneSet.has(key) || seen.has(key)) continue; // "España", ya tiene CP o repetida
                seen.add(key);
                let g = gaps.get(key);
                if (!g) {
                    g = { zone: part, key, active: 0, severity: '', event: null, expires: null, lastSeen: null };
                    gaps.set(key, g);
                }
                if (ms > (lastMs.get(key) ?? 0)) {
                    lastMs.set(key, ms);
                    g.lastSeen = when ? (a.created_at || a.effective || null) : g.lastSeen;
                }
                if (isActive) {
                    g.active++;
                    if (sevRank(a.severity) > sevRank(g.severity)) {
                        g.severity = a.severity;
                        g.event = a.event;
                        g.expires = a.expires ?? null;
                    } else if (!g.event) {
                        g.event = a.event;
                        g.expires = a.expires ?? null;
                    }
                }
            }
        }
    };
    scan(activeAlerts, true);
    scan(archivedAlerts, false);

    return [...gaps.values()].sort((a, b) =>
        (b.active > 0 ? 1 : 0) - (a.active > 0 ? 1 : 0)
        || sevRank(b.severity) - sevRank(a.severity)
        || (b.lastSeen || '').localeCompare(a.lastSeen || '')
        || a.zone.localeCompare(b.zone, 'es'));
};

/**
 * Claves de brechas nuevas respecto a un snapshot (para avisar en el panel
 * solo de las zonas que han aparecido sin CP desde la última revisión).
 * `prev === null` → primera vez: se siembra el snapshot sin avisar.
 */
export const newGapKeys = (prev: string[] | null, current: string[]): string[] =>
    prev === null ? [] : current.filter(k => !prev.includes(k));
