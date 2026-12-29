/**
 * Utilidades de fecha y hora — fuente única para toda la app.
 *
 * Los formatos visibles usan es-ES y la zona horaria de Madrid; el parseo
 * acepta timestamps, YYYYMMDD, dd/MM/yyyy (con hora opcional) e ISO.
 */

const MADRID_TZ = 'Europe/Madrid';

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

/** Fecha y hora cortas: 01/11/2026, 14:00 (o «—» si no hay fecha válida). */
export const fmtDT = (v: unknown): string => {
    const d = parseV(v);
    return d ? d.toLocaleString('es-ES', {
        timeZone: MADRID_TZ, day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit', hour12: false,
    }) : '—';
};

/** Fecha corta: 01 nov 2026 (o «—» si no hay fecha válida). */
export const fmtD = (v: unknown): string => {
    const d = parseV(v);
    return d ? d.toLocaleDateString('es-ES', {
        timeZone: MADRID_TZ, day: '2-digit', month: 'short', year: 'numeric',
    }) : '—';
};

/** Hora HH:MM (24 h) en Madrid; «—» si la fecha no es válida. */
export const formatClockTime = (v: unknown): string => {
    const d = v instanceof Date ? v : parseV(v);
    return d ? d.toLocaleTimeString('es-ES', {
        timeZone: MADRID_TZ, hour: '2-digit', minute: '2-digit', hour12: false,
    }) : '—';
};

/** Reloj HH:MM:SS de Madrid para cabeceras del panel. */
export const formatMadridClock = (d: Date): string =>
    d.toLocaleTimeString('es-ES', {
        timeZone: MADRID_TZ, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
    });

/** Clave de día YYYY-MM-DD en Madrid. */
export const madridDateKey = (d: Date): string =>
    new Intl.DateTimeFormat('sv-SE', {
        timeZone: MADRID_TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(d);

/** Tiempo relativo respecto a ahora: «hace 5 min» / «en 2 h» (o «—»). */
export const rel = (v: unknown): string => {
    const d = parseV(v);
    if (!d) return '—';
    const s = Math.round((Date.now() - d.getTime()) / 1000);
    const fut = s < 0; const a = Math.abs(s);
    const str = a < 60 ? `${a} s` : a < 3600 ? `${Math.round(a / 60)} min` : a < 86400 ? `${Math.round(a / 3600)} h` : `${Math.round(a / 86400)} d`;
    return fut ? `en ${str}` : `hace ${str}`;
};

/** true si la fecha existe y vence en menos de 3 horas (incluidas ya caducadas). */
export const expiresSoon = (v?: string): boolean => {
    const d = parseV(v);
    return !!d && d.getTime() - Date.now() < 3 * 3600 * 1000;
};

/** Clave YYYY-MM-DD en Madrid a partir de cualquier valor parseable. */
export const dayKey = (v: string): string => {
    const d = parseV(v);
    if (!d) return '—';
    return madridDateKey(d);
};

/** Lunes 00:00 de la semana de `d` (hora local). */
export const weekStart = (d: Date): Date => {
    const x = new Date(d);
    const dow = (x.getDay() + 6) % 7;
    x.setDate(x.getDate() - dow);
    x.setHours(0, 0, 0, 0);
    return x;
};
