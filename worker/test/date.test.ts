import { describe, it, expect } from 'vitest';
import {
    MADRID_TZ,
    fmtMadridDateTime,
    fmtMadridDate,
    fmtMadridLongDateTime,
    fmtMadridTimeShort,
    fmtMadridTimeLong,
    ymdMadrid,
    madridDateTimeParts,
    madridHourMinute,
    madridOffsetMs,
} from '../src/date';

describe('date: formateo único en Europe/Madrid', () => {
    const winter = new Date('2026-01-15T09:05:00Z'); // 10:05 en Madrid (UTC+1)
    const summer = new Date('2026-07-15T09:05:00Z'); // 11:05 en Madrid (UTC+2)

    it('expone la zona horaria de Madrid', () => {
        expect(MADRID_TZ).toBe('Europe/Madrid');
    });

    it('formatea fecha y hora en invierno y verano', () => {
        expect(fmtMadridDateTime(winter)).toBe('15/01/2026, 10:05');
        expect(fmtMadridDateTime(summer)).toBe('15/07/2026, 11:05');
        expect(fmtMadridDate(winter)).toBe('15/01/2026');
        expect(fmtMadridTimeShort(winter)).toBe('10:05');
        expect(fmtMadridLongDateTime(winter)).toBe('15/1/2026, 10:05:00');
        expect(fmtMadridTimeLong(winter)).toBe('10:05:00');
    });

    it('acepta strings, números y Date', () => {
        const iso = '2026-01-15T09:05:00Z';
        expect(fmtMadridDateTime(iso)).toBe('15/01/2026, 10:05');
        expect(fmtMadridDateTime(winter.getTime())).toBe('15/01/2026, 10:05');
    });

    it('ymdMadrid cambia de día a medianoche de Madrid, no de UTC', () => {
        // 23:30 UTC del 15 = 00:30 del 16 en Madrid
        expect(ymdMadrid(new Date('2026-01-15T23:30:00Z'))).toBe('2026-01-16');
        expect(ymdMadrid(new Date('2026-01-15T22:59:00Z'))).toBe('2026-01-15');
    });

    it('madridHourMinute y madridDateTimeParts usan reloj de 24 h', () => {
        expect(madridHourMinute(new Date('2026-01-15T23:30:00Z'))).toEqual({ hour: 0, minute: 30 });
        expect(madridDateTimeParts(new Date('2026-01-15T23:30:00Z'))).toEqual({
            hour: '00', minute: '30', day: '16', month: '01', year: '2026',
        });
    });

    it('madridOffsetMs devuelve +1 h en invierno y +2 h en verano', () => {
        expect(madridOffsetMs(winter)).toBe(60 * 60 * 1000);
        expect(madridOffsetMs(summer)).toBe(2 * 60 * 60 * 1000);
    });
});
