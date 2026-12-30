/* Formateo de fechas del Worker: única fuente para servidor, siempre en la
   zona horaria de Madrid (Europe/Madrid). Sustituye a los formateos ad hoc
   repartidos por alerts-check, daily, emails, notifications, senders, tests
   y páginas del panel. */

export const MADRID_TZ = 'Europe/Madrid';

function toDate(value: string | number | Date): Date {
    return value instanceof Date ? value : new Date(value);
}

/** "29/12/2026, 10:15" (es-ES, día/mes/año y hora:minuto en Madrid). */
export function fmtMadridDateTime(value: string | number | Date): string {
    return toDate(value).toLocaleString('es-ES', {
        timeZone: MADRID_TZ,
        day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit',
    });
}

/** "29/12/2026" (es-ES, solo fecha en Madrid). */
export function fmtMadridDate(value: string | number | Date): string {
    return toDate(value).toLocaleDateString('es-ES', {
        timeZone: MADRID_TZ,
        day: '2-digit', month: '2-digit', year: 'numeric',
    });
}

/** Formato largo por defecto de es-ES en Madrid (fecha y hora con segundos). */
export function fmtMadridLongDateTime(value: string | number | Date): string {
    return toDate(value).toLocaleString('es-ES', { timeZone: MADRID_TZ });
}

/** "10:15" para mensajes cortos (p. ej. vigencia de una alerta). */
export function fmtMadridTimeShort(value: string | number | Date): string {
    return toDate(value).toLocaleString('es-ES', {
        timeZone: MADRID_TZ,
        hour: '2-digit', minute: '2-digit',
    });
}

/** Hora local de Madrid con segundos (p. ej. altas del resumen diario). */
export function fmtMadridTimeLong(value: string | number | Date): string {
    return toDate(value).toLocaleTimeString('es-ES', { timeZone: MADRID_TZ });
}

/** "YYYY-MM-DD" en Madrid (clave diaria estable para cron/deduplicación). */
export function ymdMadrid(value: string | number | Date = new Date()): string {
    return toDate(value).toLocaleDateString('en-CA', {
        timeZone: MADRID_TZ,
        year: 'numeric', month: '2-digit', day: '2-digit',
    });
}

/** Partes de la fecha/hora local de Madrid, ya formateadas (2 dígitos). */
export function madridDateTimeParts(date: Date = new Date()): {
    hour: string; minute: string; day: string; month: string; year: string;
} {
    const parts = new Intl.DateTimeFormat('es-ES', {
        timeZone: MADRID_TZ,
        hour: '2-digit', minute: '2-digit',
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour12: false,
    }).formatToParts(date);
    const get = (type: Intl.DateTimeFormatPartTypes) => parts.find(p => p.type === type)?.value ?? '';
    return {
        hour: get('hour'),
        minute: get('minute'),
        day: get('day'),
        month: get('month'),
        year: get('year'),
    };
}

/** Hora y minuto numéricos en Madrid (0–23 / 0–59). */
export function madridHourMinute(date: Date = new Date()): { hour: number; minute: number } {
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: MADRID_TZ,
        hour: '2-digit', minute: '2-digit',
        hourCycle: 'h23',
    }).formatToParts(date);
    const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find(p => p.type === type)?.value ?? 0);
    return { hour: get('hour'), minute: get('minute') };
}

/** Desfase (ms) de la hora local de Madrid respecto a UTC en un instante dado. */
export function madridOffsetMs(date: Date): number {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: MADRID_TZ,
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit',
        hourCycle: 'h23',
    }).formatToParts(date);
    const getVal = (type: Intl.DateTimeFormatPartTypes) => parts.find(p => p.type === type)?.value ?? '00';
    const localAsUtc = new Date(`${getVal('year')}-${getVal('month')}-${getVal('day')}T${getVal('hour')}:${getVal('minute')}:${getVal('second')}Z`);
    return localAsUtc.getTime() - date.getTime();
}
