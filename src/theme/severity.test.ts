import { describe, expect, it } from 'vitest';
import {
    SEVERITY_CARD,
    SEVERITY_HEX,
    SEVERITY_LABEL,
    SEVERITY_NAME,
    SEVERITY_RANK,
    SEVERITY_SHORT_LABEL,
    severityCard,
    severityHex,
    severityKey,
    severityLabel,
    severityName,
    severityRank,
    severityShortLabel,
} from './severity';

describe('severityHex', () => {
    it('devuelve el hex para cada severidad conocida', () => {
        expect(severityHex('red')).toBe(SEVERITY_HEX.red);
        expect(severityHex('orange')).toBe(SEVERITY_HEX.orange);
        expect(severityHex('yellow')).toBe(SEVERITY_HEX.yellow);
        expect(severityHex('green')).toBe(SEVERITY_HEX.green);
        expect(severityHex('unknown')).toBe(SEVERITY_HEX.unknown);
    });

    it('cae en unknown para valores desconocidos o vacíos', () => {
        expect(severityHex('blue')).toBe(SEVERITY_HEX.unknown);
        expect(severityHex('')).toBe(SEVERITY_HEX.unknown);
        expect(severityHex(undefined)).toBe(SEVERITY_HEX.unknown);
        expect(severityHex('constructor')).toBe(SEVERITY_HEX.unknown);
    });

    it('siempre devuelve un color válido con #', () => {
        for (const key of Object.keys(SEVERITY_HEX)) {
            expect(SEVERITY_HEX[key as keyof typeof SEVERITY_HEX]).toMatch(/^#[0-9a-f]{6}$/);
        }
    });
});

describe('SEVERITY_RANK', () => {
    it('ordena de menor a mayor: unknown < green < yellow < orange < red', () => {
        expect(SEVERITY_RANK.unknown).toBeLessThan(SEVERITY_RANK.green);
        expect(SEVERITY_RANK.green).toBeLessThan(SEVERITY_RANK.yellow);
        expect(SEVERITY_RANK.yellow).toBeLessThan(SEVERITY_RANK.orange);
        expect(SEVERITY_RANK.orange).toBeLessThan(SEVERITY_RANK.red);
    });
});

describe('SEVERITY_LABEL', () => {
    it('tiene etiqueta para todas las claves de SEVERITY_HEX', () => {
        for (const key of Object.keys(SEVERITY_HEX)) {
            expect(SEVERITY_LABEL[key]).toBeTruthy();
            expect(SEVERITY_SHORT_LABEL[key]).toBeTruthy();
            expect(SEVERITY_NAME[key]).toBeTruthy();
        }
    });
});

describe('severityKey / severityRank', () => {
    it('normaliza severidades conocidas y cae en unknown', () => {
        expect(severityKey('red')).toBe('red');
        expect(severityKey('orange')).toBe('orange');
        expect(severityKey('blue')).toBe('unknown');
        expect(severityKey('constructor')).toBe('unknown');
        expect(severityKey(undefined)).toBe('unknown');
    });

    it('ordena por rango y devuelve 0 para desconocidas', () => {
        expect(severityRank('red')).toBe(4);
        expect(severityRank('orange')).toBe(3);
        expect(severityRank('yellow')).toBe(2);
        expect(severityRank('green')).toBe(1);
        expect(severityRank('unknown')).toBe(0);
        expect(severityRank('nope')).toBe(0);
        expect(severityRank(undefined)).toBe(0);
    });
});

describe('etiquetas de severidad', () => {
    it('severityLabel devuelve la etiqueta completa con fallback', () => {
        expect(severityLabel('red')).toBe('NIVEL ROJO');
        expect(severityLabel('yellow')).toBe('NIVEL AMARILLO');
        expect(severityLabel('nope')).toBe('SIN NIVEL');
        expect(severityLabel(undefined)).toBe('SIN NIVEL');
    });

    it('severityShortLabel devuelve la etiqueta corta en mayúsculas', () => {
        expect(severityShortLabel('red')).toBe('ROJA');
        expect(severityShortLabel('orange')).toBe('NARANJA');
        expect(severityShortLabel('yellow')).toBe('AMARILLA');
        expect(severityShortLabel('green')).toBe('VERDE');
        expect(severityShortLabel('nope')).toBe('SIN NIVEL');
    });

    it('severityName devuelve el nombre con inicial mayúscula', () => {
        expect(severityName('red')).toBe('Rojo');
        expect(severityName('orange')).toBe('Naranja');
        expect(severityName('yellow')).toBe('Amarillo');
        expect(severityName('nope')).toBe('Sin nivel');
    });
});

describe('severityCard', () => {
    it('devuelve las clases de la severidad y cae en unknown', () => {
        expect(severityCard('red')).toBe(SEVERITY_CARD.red);
        expect(severityCard('green')).toBe(SEVERITY_CARD.green);
        expect(severityCard('nope')).toBe(SEVERITY_CARD.unknown);
        expect(severityCard(undefined)).toBe(SEVERITY_CARD.unknown);
    });

    it('todas las severidades tienen clases completas', () => {
        for (const key of Object.keys(SEVERITY_CARD)) {
            const card = SEVERITY_CARD[key as keyof typeof SEVERITY_CARD];
            expect(card.bar).toBeTruthy();
            expect(card.chip).toBeTruthy();
            expect(card.icon).toBeTruthy();
        }
    });
});
