import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    dayKey,
    expiresSoon,
    fmtD,
    fmtDT,
    formatClockTime,
    formatMadridClock,
    madridDateKey,
    parseV,
    rel,
    weekStart,
} from './date';

describe('parseV', () => {
    it('acepta timestamps, ISO, YYYYMMDD y fechas españolas', () => {
        expect(parseV('2026-11-01T13:00:00Z')?.toISOString()).toBe('2026-11-01T13:00:00.000Z');
        expect(parseV('20261101')?.toISOString()).toBe('2026-11-01T00:00:00.000Z');
        expect(parseV('01/11/2026')?.toISOString()).toBe('2026-11-01T00:00:00.000Z');
        expect(parseV('01/11/2026 14:30')?.toISOString()).toBe('2026-11-01T14:30:00.000Z');
        expect(fmtD(parseV('forecast-2026-11-01'))).toBe('01 nov 2026');
        expect(parseV(1_800_000_000_000)?.toISOString()).toBe('2027-01-15T08:00:00.000Z');
        expect(parseV('1800000000000')?.toISOString()).toBe('2027-01-15T08:00:00.000Z');
    });

    it('devuelve null para valores vacíos o inválidos', () => {
        expect(parseV(null)).toBeNull();
        expect(parseV(undefined)).toBeNull();
        expect(parseV('')).toBeNull();
        expect(parseV('no-es-fecha')).toBeNull();
        expect(parseV(Number.NaN)).toBeNull();
    });
});

describe('formatos de fecha en hora de Madrid', () => {
    it('fmtDT formatea fecha y hora cortas', () => {
        expect(fmtDT('2026-11-01T13:00:00Z')).toBe('01/11/2026, 14:00');
        expect(fmtDT('nada')).toBe('—');
    });

    it('fmtD formatea fecha corta', () => {
        expect(fmtD('2026-11-01T13:00:00Z')).toBe('01 nov 2026');
        expect(fmtD('nada')).toBe('—');
    });

    it('formatClockTime y formatMadridClock usan HH:MM y HH:MM:SS', () => {
        expect(formatClockTime('2026-11-01T13:00:00Z')).toBe('14:00');
        expect(formatClockTime(new Date('2026-11-01T13:00:00Z'))).toBe('14:00');
        expect(formatClockTime('nada')).toBe('—');
        expect(formatMadridClock(new Date('2026-11-01T13:05:09Z'))).toBe('14:05:09');
    });

    it('madridDateKey y dayKey devuelven YYYY-MM-DD', () => {
        expect(madridDateKey(new Date('2026-11-01T23:30:00Z'))).toBe('2026-11-02');
        expect(dayKey('2026-11-01T13:00:00Z')).toBe('2026-11-01');
        expect(dayKey('nada')).toBe('—');
    });
});

describe('rel', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it('calcula tiempos pasados y futuros', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-11-01T12:00:00Z'));
        expect(rel('2026-11-01T11:59:30Z')).toBe('hace 30 s');
        expect(rel('2026-11-01T11:30:00Z')).toBe('hace 30 min');
        expect(rel('2026-11-01T10:00:00Z')).toBe('hace 2 h');
        expect(rel('2026-10-30T12:00:00Z')).toBe('hace 2 d');
        expect(rel('2026-11-01T14:00:00Z')).toBe('en 2 h');
        expect(rel('nada')).toBe('—');
    });
});

describe('expiresSoon', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it('es true si caduca en menos de 3 horas o ya caducó', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-11-01T12:00:00Z'));
        expect(expiresSoon('2026-11-01T14:59:00Z')).toBe(true);
        expect(expiresSoon('2026-11-01T15:01:00Z')).toBe(false);
        expect(expiresSoon('2026-11-01T11:00:00Z')).toBe(true);
        expect(expiresSoon(undefined)).toBe(false);
        expect(expiresSoon('nada')).toBe(false);
    });
});

describe('weekStart', () => {
    it('devuelve el lunes 00:00 de la semana local', () => {
        const thursday = new Date(2026, 10, 5, 15, 45, 30);
        const start = weekStart(thursday);
        expect(start.getDay()).toBe(1);
        expect(start.getHours()).toBe(0);
        expect(start.getMinutes()).toBe(0);
        expect(start.getSeconds()).toBe(0);
        expect(start.getMilliseconds()).toBe(0);
        expect(start.getDate()).toBe(2);
        expect(start.getMonth()).toBe(10);
    });
});
