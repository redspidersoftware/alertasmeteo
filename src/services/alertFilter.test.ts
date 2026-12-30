import { describe, expect, it } from 'vitest';
import {
    filterAlertsByPreferences,
    normalizePhenomenon,
    PHENOMENA_KEYWORDS,
    PHENOMENA_OPTIONS,
} from './alertFilter';
import type { WeatherAlert } from '../types';

const makeAlert = (overrides: Partial<WeatherAlert>): WeatherAlert => ({
    id: 'a1',
    sent: '2026-12-17T10:00:00Z',
    event: 'Viento',
    severity: 'yellow',
    headline: '',
    description: '',
    instruction: '',
    area: 'Madrid',
    expires: '2026-12-17T20:00:00Z',
    language: 'es',
    raw: {} as WeatherAlert['raw'],
    ...overrides,
});

describe('filterAlertsByPreferences', () => {
    const alerts = [
        makeAlert({ id: 'viento', event: 'Viento para el litoral', severity: 'yellow' }),
        makeAlert({ id: 'lluvia', event: 'Lluvia intensa', severity: 'orange' }),
        makeAlert({ id: 'nieve', event: 'Nieve en alta montaña', severity: 'red' }),
        makeAlert({ id: 'rara', event: 'Fenómeno no catalogado', severity: 'yellow' }),
        makeAlert({ id: 'desc', event: 'Alerta genérica', severity: 'unknown' }),
    ];

    it('devuelve todas las alertas si ambas listas están vacías', () => {
        expect(filterAlertsByPreferences(alerts, [], [])).toHaveLength(5);
        expect(filterAlertsByPreferences(alerts, [], [])).toBe(alerts);
    });

    it('filtra por severidad preferida', () => {
        const result = filterAlertsByPreferences(alerts, ['red'], []);
        // 'desc' tiene severidad desconocida → nunca se oculta
        expect(result.map((a) => a.id)).toEqual(['nieve', 'desc']);
    });

    it('filtra por fenómeno preferido usando el evento de AEMET', () => {
        const result = filterAlertsByPreferences(alerts, [], ['lluvia']);
        // 'rara' y 'desc' no son clasificables → no se ocultan
        expect(result.map((a) => a.id)).toEqual(['lluvia', 'rara', 'desc']);
    });

    it('aplica severidad y fenómeno a la vez (AND)', () => {
        const result = filterAlertsByPreferences(alerts, ['orange', 'red'], ['nieve']);
        expect(result.map((a) => a.id)).toEqual(['nieve', 'desc']);
    });

    it('muestra siempre las alertas de severidad desconocida', () => {
        const result = filterAlertsByPreferences(alerts, ['red'], []);
        expect(result.map((a) => a.id)).toContain('desc');
    });

    it('muestra siempre los eventos que no encajan con ninguna categoría', () => {
        const result = filterAlertsByPreferences(alerts, [], ['viento']);
        // 'rara' y 'desc' no son clasificables → no se ocultan
        expect(result.map((a) => a.id)).toEqual(['viento', 'rara', 'desc']);
    });

    it('no muta la lista original', () => {
        const before = alerts.length;
        filterAlertsByPreferences(alerts, ['red'], []);
        expect(alerts).toHaveLength(before);
    });

    it('tolera eventos vacíos o inexistentes', () => {
        const odd = [makeAlert({ id: 'x', event: '', severity: 'yellow' })];
        // Evento vacío → no clasificable → se muestra; y sin filtro de severidad activo
        expect(filterAlertsByPreferences(odd, [], ['viento'])).toHaveLength(1);
        // Severidad desconocida → se muestra aunque el resto no encaje
        const unknownSev = [makeAlert({ id: 'y', event: '', severity: 'unknown' })];
        expect(filterAlertsByPreferences(unknownSev, ['red'], ['viento'])).toHaveLength(1);
    });

    it('filtra alertas de nieblas con la opción "nieblas"', () => {
        const niebla = makeAlert({ id: 'niebla', event: 'Aviso de nieblas de nivel amarillo', severity: 'yellow' });
        const viento = makeAlert({ id: 'viento', event: 'Aviso de viento de nivel amarillo', severity: 'yellow' });
        expect(filterAlertsByPreferences([niebla, viento], [], ['nieblas']).map((a) => a.id)).toEqual(['niebla']);
    });

    it('migra la preferencia antigua "visibilidad" a "nieblas"', () => {
        const niebla = makeAlert({ id: 'niebla', event: 'Aviso de nieblas de nivel amarillo', severity: 'yellow' });
        expect(filterAlertsByPreferences([niebla], [], ['visibilidad']).map((a) => a.id)).toEqual(['niebla']);
        expect(normalizePhenomenon(' Visibilidad ')).toBe('nieblas');
        expect(normalizePhenomenon('Nieblas')).toBe('nieblas');
    });
});

describe('PHENOMENA_KEYWORDS', () => {
    it('cada fenómeno tiene al menos una palabra clave', () => {
        for (const [key, words] of PHENOMENA_KEYWORDS) {
            expect(key.length, `fenómeno "${key}" sin palabras clave`).toBeGreaterThan(0);
            expect(words.length, `fenómeno "${key}" sin palabras clave`).toBeGreaterThan(0);
        }
    });

    it('incluye los fenómenos que ofrece la UI de Ajustes', () => {
        const keys = PHENOMENA_KEYWORDS.map(([k]) => k);
        for (const opt of PHENOMENA_OPTIONS) {
            expect(keys, `falta el fenómeno "${opt}" en PHENOMENA_KEYWORDS`).toContain(opt);
        }
        expect(PHENOMENA_OPTIONS).toContain('nieblas');
        expect(PHENOMENA_OPTIONS).not.toContain('visibilidad');
    });
});
