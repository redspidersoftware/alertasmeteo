import { describe, expect, it } from 'vitest';
import { SEVERITY_HEX, SEVERITY_LABEL, SEVERITY_RANK, severityHex } from './severity';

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
        }
    });
});
