import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    alertZoneKeys,
    appSeverityToAemet,
    ch,
    dayKey,
    expiresSoon,
    extractFnError,
    fmtD,
    fmtDT,
    gapZones,
    newGapKeys,
    normalizeZone,
    orphanZones,
    parseAudit,
    parseHours,
    parseLevels,
    parseV,
    rel,
    sev,
    sevRank,
    weekStart,
} from './helpers';
import { AEMET_SEV_FALLBACK } from '../../theme/admin';
import type { PostalMapping, WeatherAlert } from './types';

describe('parseV', () => {
    it('devuelve null para vacíos', () => {
        expect(parseV(null)).toBeNull();
        expect(parseV(undefined)).toBeNull();
        expect(parseV('')).toBeNull();
        expect(parseV('   ')).toBeNull();
    });

    it('acepta números de timestamp', () => {
        const d = parseV(1_700_000_000_000);
        expect(d).toBeInstanceOf(Date);
        expect(d!.getTime()).toBe(1_700_000_000_000);
    });

    it('acepta strings de timestamp largos', () => {
        expect(parseV('1700000000000')!.getTime()).toBe(1_700_000_000_000);
    });

    it('interpreta YYYYMMDD en UTC', () => {
        const d = parseV('20261101');
        expect(d!.toISOString().startsWith('2026-11-01')).toBe(true);
    });

    it('interpreta dd/MM/yyyy (y con hora) en UTC', () => {
        const d = parseV('01/11/2026');
        expect(d!.toISOString().startsWith('2026-11-01')).toBe(true);
        const dh = parseV('01/11/2026 10:30');
        expect(dh!.toISOString()).toBe('2026-11-01T10:30:00.000Z');
    });

    it('extrae fecha ISO embebida (forecast-2026-11-01)', () => {
        // El parseo puede caer en UTC o en local según el motor: comprobamos
        // que el día resultante es el 1 de noviembre de 2026.
        const d = parseV('forecast-2026-11-01')!;
        expect(d.getFullYear()).toBe(2026);
        expect(d.getMonth()).toBe(10); // noviembre (0-based)
        expect(d.getDate()).toBe(1);
    });

    it('acepta ISO estándar', () => {
        const d = parseV('2026-06-15T12:00:00Z');
        expect(d!.toISOString()).toBe('2026-06-15T12:00:00.000Z');
    });

    it('devuelve null para basura', () => {
        expect(parseV('no es fecha')).toBeNull();
        expect(parseV(NaN)).toBeNull();
    });
});

describe('fmtDT / fmtD', () => {
    it('devuelve — cuando no hay fecha', () => {
        expect(fmtDT(null)).toBe('—');
        expect(fmtD('basura')).toBe('—');
    });

    it('formatea fechas válidas', () => {
        expect(fmtDT('20261101')).toMatch(/01\/11\/2026/);
        expect(fmtD('20261101')).toMatch(/01/);
        expect(fmtD('20261101')).toMatch(/2026/);
    });
});

describe('rel', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('describe tiempos pasados', () => {
        vi.setSystemTime(new Date('2026-06-15T12:00:00Z'));
        expect(rel('15/06/2026 11:59')).toBe('hace 1 min');
        expect(rel('15/06/2026 11:00')).toBe('hace 1 h');
        expect(rel('14/06/2026 12:00')).toBe('hace 1 d');
        expect(rel('15/06/2026 11:59:30')).toBe('—'); // sin segundos en el formato dd/MM/yyyy HH:mm
    });

    it('describe tiempos futuros con "en"', () => {
        vi.setSystemTime(new Date('2026-06-15T12:00:00Z'));
        expect(rel('15/06/2026 12:30')).toBe('en 30 min');
        expect(rel('15/06/2026 14:00')).toBe('en 2 h');
    });

    it('devuelve — sin fecha', () => {
        expect(rel(null)).toBe('—');
    });
});

describe('expiresSoon', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('es true si vence en menos de 3 horas', () => {
        vi.setSystemTime(new Date('2026-06-15T12:00:00Z'));
        expect(expiresSoon('15/06/2026 14:00')).toBe(true);
        expect(expiresSoon('15/06/2026 12:30')).toBe(true);
    });

    it('es false si vence más tarde o no hay fecha', () => {
        vi.setSystemTime(new Date('2026-06-15T12:00:00Z'));
        expect(expiresSoon('15/06/2026 16:00')).toBe(false);
        expect(expiresSoon(undefined)).toBe(false);
        expect(expiresSoon('basura')).toBe(false);
    });
});

describe('parseHours / parseLevels / parseAudit', () => {
    it('parseHours devuelve el array numérico o el fallback', () => {
        expect(parseHours('[1,2,3]', [])).toEqual([1, 2, 3]);
        expect(parseHours('', [8, 20])).toEqual([8, 20]);
        expect(parseHours('no-json', [5])).toEqual([5]);
        expect(parseHours('{}', [5])).toEqual([5]);
    });

    it('parseLevels devuelve niveles o el default red/orange', () => {
        expect(parseLevels('["red"]')).toEqual(['red']);
        expect(parseLevels('')).toEqual(['red', 'orange']);
        expect(parseLevels('basura')).toEqual(['red', 'orange']);
        expect(parseLevels('42')).toEqual(['red', 'orange']);
    });

    it('parseAudit filtra entradas inválidas', () => {
        expect(parseAudit(undefined)).toEqual([]);
        expect(parseAudit('')).toEqual([]);
        expect(parseAudit('basura')).toEqual([]);
        const valid = JSON.stringify([
            { t: '2026-01-01', what: 'login' },
            { t: '2026-01-02', what: 'logout' },
            { t: 123, what: 'mal' },
            { what: 'sin-t' },
            null,
        ]);
        const out = parseAudit(valid);
        expect(out).toHaveLength(2);
        expect(out[0]!.what).toBe('login');
    });
});

describe('dayKey / weekStart', () => {
    it('dayKey devuelve YYYY-MM-DD en horario de Madrid', () => {
        expect(dayKey('20261101')).toBe('2026-11-01');
        expect(dayKey('basura')).toBe('—');
    });

    it('weekStart retrocede al lunes y pone la hora a 00:00', () => {
        // 2026-06-17 es miércoles → lunes 2026-06-15
        const mon = weekStart(new Date('2026-06-17T15:30:00'));
        expect(mon.getDay()).toBe(1);
        expect(mon.getHours()).toBe(0);
        expect(mon.getDate()).toBe(15);
        // un lunes se queda en el mismo día
        const same = weekStart(new Date('2026-06-15T10:00:00'));
        expect(same.getDate()).toBe(15);
    });
});

describe('sev / appSeverityToAemet / ch', () => {
    it('sev resuelve severidades AEMET conocidas', () => {
        expect(sev('Extreme').label).toBe('Extrema');
        expect(sev('Severe').label).toBe('Severa');
        expect(sev('Moderate').label).toBe('Moderada');
    });

    it('sev cae en el fallback con valores desconocidos', () => {
        // label = s || 'Info': cadena vacía → "Info", desconocida → se muestra tal cual
        expect(sev('').label).toBe('Info');
        expect(sev('desconocida').label).toBe('desconocida');
        expect(sev('desconocida').bg).toBe(AEMET_SEV_FALLBACK.bg);
    });

    it('appSeverityToAemet mapea la escala de la app', () => {
        expect(appSeverityToAemet('red')).toBe('Extreme');
        expect(appSeverityToAemet('orange')).toBe('Severe');
        expect(appSeverityToAemet('yellow')).toBe('Moderate');
        expect(appSeverityToAemet('green')).toBe('Minor');
        expect(appSeverityToAemet('otra')).toBe('otra');
    });

    it('ch resuelve canales conocidos y cae en neutral', () => {
        expect(ch('email').label).toBe('Email');
        expect(ch('telegram').label).toBe('Telegram');
        expect(ch('push').label).toBe('Push');
        expect(ch('sms').label).toBe('sms');
        expect(ch('').label).toBe('—');
    });
});

describe('normalizeZone / alertZoneKeys / orphanZones', () => {
    it('normalizeZone quita acentos, puntuación y colapsa espacios', () => {
        expect(normalizeZone('Costa - Ampurdán')).toBe('costa ampurdan');
        expect(normalizeZone('  COSTA   AMPURDÁN  ')).toBe('costa ampurdan');
        expect(normalizeZone('')).toBe('');
        expect(normalizeZone(undefined as unknown as string)).toBe('');
    });

    it('alertZoneKeys divide por ; e ignora España', () => {
        expect(alertZoneKeys('España;Costa - Ampurdán;Girona')).toEqual(['costa ampurdan', 'girona']);
        expect(alertZoneKeys(undefined)).toEqual([]);
        expect(alertZoneKeys('España')).toEqual([]);
    });

    it('orphanZones devuelve las zonas de la base que ninguna alerta menciona', () => {
        const postal = [
            { aemet_zone_name: 'Costa - Ampurdán' },
            { aemet_zone_name: 'Girona' },
            { aemet_zone_name: 'Zaragoza' },
        ] as unknown as PostalMapping[];
        const alerts = [
            { area_desc: 'Costa - Ampurdán' },
        ] as unknown as WeatherAlert[];

        expect(orphanZones(postal, alerts)).toEqual(['Girona', 'Zaragoza']);
    });

    it('orphanZones devuelve vacío si todo está mencionado', () => {
        const postal = [{ aemet_zone_name: 'Girona' }] as unknown as PostalMapping[];
        const alerts = [{ area_desc: 'Girona' }] as unknown as WeatherAlert[];
        expect(orphanZones(postal, alerts)).toEqual([]);
    });

    it('orphanZones ignora "España" en las alertas', () => {
        const postal = [{ aemet_zone_name: 'Zaragoza' }] as unknown as PostalMapping[];
        const alerts = [{ area_desc: 'España' }] as unknown as WeatherAlert[];
        expect(orphanZones(postal, alerts)).toEqual(['Zaragoza']);
    });
});

describe('extractFnError', () => {
    const jsonResponse = (body: unknown, status = 200) =>
        new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

    it('lee el mensaje del body JSON de la Edge Function', async () => {
        const res = jsonResponse({ success: false, error: 'Error real de la función' });
        const out = await extractFnError(res, new Error('non-2xx status code'));
        expect(out.message).toBe('Error real de la función');
        expect(out.sessionExpired).toBe(false);
    });

    it('acepta también el campo message', async () => {
        const res = jsonResponse({ message: 'Otro formato' });
        const out = await extractFnError(res, null);
        expect(out.message).toBe('Otro formato');
    });

    it('marca sesión caducada con status 401', async () => {
        const res = jsonResponse({ error: 'Token expirado' }, 401);
        const out = await extractFnError(res, new Error('non-2xx'));
        expect(out.sessionExpired).toBe(true);
    });

    it('detecta caducidad por el mensaje aunque el status no sea 401', async () => {
        const res = jsonResponse({ error: 'Sesión no válida' }, 403);
        const out = await extractFnError(res, null);
        expect(out.sessionExpired).toBe(true);
    });

    it('convierte FunctionsFetchError en mensaje de conexión', async () => {
        const err = Object.assign(new Error('fetch failed'), { name: 'FunctionsFetchError' });
        const out = await extractFnError(undefined, err);
        expect(out.message).toContain('conexión a internet');
        expect(out.sessionExpired).toBe(false);
    });

    it('convierte FunctionsRelayError en mensaje de relay', async () => {
        const err = Object.assign(new Error('relay'), { name: 'FunctionsRelayError' });
        const out = await extractFnError(undefined, err);
        expect(out.message).toContain('relay');
    });

    it('con 401 sin body devuelve sesión caducada', async () => {
        const res = new Response('no json', { status: 401 });
        const out = await extractFnError(res, new Error('non-2xx'));
        expect(out.sessionExpired).toBe(true);
        expect(out.message).toContain('Sesión');
    });

    it('usa el mensaje del error como último recurso', async () => {
        const out = await extractFnError(undefined, new Error('fallo raro'));
        expect(out.message).toBe('fallo raro');
        expect(out.sessionExpired).toBe(false);
    });

    it('con error sin mensaje ni response da el genérico', async () => {
        const out = await extractFnError(undefined, null);
        expect(out.message).toBe('Error de conexión con el servidor.');
    });
});

describe('gapZones (zonas AEMET sin CP)', () => {
    const P = (zone: string, cp = '17001') =>
        ({ postal_code: cp, aemet_zone_name: zone, province: 'Girona' }) as PostalMapping;
    const A = (over: Partial<WeatherAlert>): WeatherAlert =>
        ({ id: 'a', event: 'Aviso', severity: 'Moderate', area_desc: 'España', ...over }) as WeatherAlert;

    it('detecta las zonas sin CP aunque el nombre difiera en acentos o puntuación', () => {
        const gaps = gapZones(
            [P('Girona')],
            [A({ id: '1', event: 'Lluvia fuerte', severity: 'Extreme', area_desc: 'España;Costa - Ampurdán;Girona', created_at: '2026-12-01T10:00:00Z', expires: '2026-12-02T10:00:00Z' })],
            [],
        );
        // "Girona" tiene CP y "España" se ignora → solo la brecha, con el nombre original
        expect(gaps).toHaveLength(1);
        expect(gaps[0]!.zone).toBe('Costa - Ampurdán');
        expect(gaps[0]!.key).toBe('costa ampurdan');
        expect(gaps[0]!.active).toBe(1);
        expect(gaps[0]!.severity).toBe('Extreme');
        expect(gaps[0]!.event).toBe('Lluvia fuerte');
        expect(gaps[0]!.lastSeen).toBe('2026-12-01T10:00:00Z');
    });

    it('las zonas solo archivadas no cuentan como activas y usan la fecha más reciente', () => {
        const gaps = gapZones([], [], [
            A({ id: '1', event: 'Viento', severity: 'Severe', area_desc: 'Levante', created_at: '2026-11-01T00:00:00Z' }),
            A({ id: '2', event: 'Nieve', severity: 'Minor', area_desc: 'Levante', created_at: '2026-11-20T00:00:00Z' }),
        ]);
        expect(gaps).toHaveLength(1);
        expect(gaps[0]!.active).toBe(0);
        expect(gaps[0]!.severity).toBe('');
        expect(gaps[0]!.lastSeen).toBe('2026-11-20T00:00:00Z');
    });

    it('ordena: primero con alertas activas, luego por severidad y recencia', () => {
        const gaps = gapZones(
            [],
            [
                A({ id: '1', event: 'Leve', severity: 'Minor', area_desc: 'Zona B', created_at: '2026-12-02T00:00:00Z' }),
                A({ id: '2', event: 'Extrema', severity: 'Extreme', area_desc: 'Zona A', created_at: '2026-12-01T00:00:00Z' }),
            ],
            [A({ id: '3', event: 'Archivada', severity: 'Severe', area_desc: 'Zona C', created_at: '2026-12-03T00:00:00Z' })],
        );
        expect(gaps.map(g => g.zone)).toEqual(['Zona A', 'Zona B', 'Zona C']);
    });

    it('cuenta cada zona una vez por alerta aunque aparezca repetida', () => {
        const gaps = gapZones([], [
            A({ id: '1', area_desc: 'Levante' }),
            A({ id: '2', area_desc: 'Levante;Levante', severity: 'Severe' }),
        ], []);
        expect(gaps).toHaveLength(1);
        expect(gaps[0]!.active).toBe(2);
        // La más severa manda para el chip
        expect(gaps[0]!.severity).toBe('Severe');
    });

    it('devuelve vacío si todas las zonas del catálogo tienen CP', () => {
        expect(gapZones([P('Girona')], [A({ area_desc: 'Girona' })], [])).toEqual([]);
    });
});

describe('sevRank', () => {
    it('acepta claves AEMET y de la app, y 0 para desconocidas', () => {
        expect(sevRank('Extreme')).toBe(4);
        expect(sevRank('red')).toBe(4);
        expect(sevRank('Severe')).toBe(3);
        expect(sevRank('orange')).toBe(3);
        expect(sevRank('')).toBe(0);
        expect(sevRank('inventada')).toBe(0);
    });
});

describe('newGapKeys (snapshot de avisos)', () => {
    it('la primera vez (sin snapshot) no devuelve nada: solo se siembra', () => {
        expect(newGapKeys(null, ['a', 'b'])).toEqual([]);
    });

    it('devuelve solo las zonas nuevas desde el snapshot', () => {
        expect(newGapKeys(['a'], ['a', 'b', 'c'])).toEqual(['b', 'c']);
    });

    it('una zona que desaparece no es "nueva"', () => {
        expect(newGapKeys(['a', 'b'], ['a'])).toEqual([]);
    });
});
