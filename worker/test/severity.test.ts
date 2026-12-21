import { describe, it, expect } from 'vitest';
import {
    SEVERITY_ES, SEVERITY_LABEL, SEVERITY_EMOJI, SEVERITY_RANK, SEVERITY_RANK_LOWER,
    SEVERITY_COLOR, SEVERITY_ORDER_MAIN, SEVERITY_META, SEVERITY_PILL_COLORS,
    severityEs, severityLabel, severityEmoji, severityLabelEmoji, severityRank,
    severityMeta, compareSeverityDesc,
} from '../src/severity';

describe('severity: fuentes únicas de presentación', () => {
    it('cubre las 4 severidades de AEMET', () => {
        for (const sev of ['Extreme', 'Severe', 'Moderate', 'Minor']) {
            expect(SEVERITY_ES[sev]).toBeTruthy();
            expect(SEVERITY_LABEL[sev]).toMatch(/^Nivel /);
            expect(SEVERITY_EMOJI[sev]).toBeTruthy();
            expect(SEVERITY_RANK[sev]).toBeGreaterThan(0);
            expect(SEVERITY_COLOR[sev]).toBeTruthy();
        }
    });

    it('la prioridad decrece con la gravedad', () => {
        expect(SEVERITY_RANK.Extreme).toBeGreaterThan(SEVERITY_RANK.Severe);
        expect(SEVERITY_RANK.Severe).toBeGreaterThan(SEVERITY_RANK.Moderate);
        expect(SEVERITY_RANK.Moderate).toBeGreaterThan(SEVERITY_RANK.Minor);
        expect(SEVERITY_RANK_LOWER.extreme).toBe(SEVERITY_RANK.Extreme);
    });

    it('el orden de resumen excluye Minor (comportamiento histórico)', () => {
        expect(SEVERITY_ORDER_MAIN).toEqual(['Extreme', 'Severe', 'Moderate']);
        expect(SEVERITY_ORDER_MAIN).not.toContain('Minor' as never);
    });

    it('severityEs acepta formato AEMET y minúsculas', () => {
        expect(severityEs('Extreme')).toBe('Rojo');
        expect(severityEs('extreme')).toBe('Rojo');
        expect(severityEs('SEVERE')).toBe('Naranja');
        expect(severityEs('Moderate')).toBe('Amarillo');
        expect(severityEs('Minor')).toBe('Verde');
        expect(severityEs(undefined)).toBe('Amarillo');
        expect(severityEs('Desconocida')).toBe('Amarillo');
    });

    it('severityLabel y severityEmoji respetan fallbacks', () => {
        expect(severityLabel('Severe')).toBe('Nivel Naranja');
        expect(severityLabel('nada')).toBe('Aviso meteorológico');
        expect(severityLabel('nada', 'x')).toBe('x');
        expect(severityEmoji('Extreme')).toBe('🔴');
        expect(severityEmoji(null, '🔔')).toBe('🔔');
        expect(severityLabelEmoji('Severe')).toBe('Nivel Naranja 🟠');
        expect(severityLabelEmoji('zzz', 'fb')).toBe('fb');
    });

    it('severityRank ignora mayúsculas y desconocidos vale 0', () => {
        expect(severityRank('extreme')).toBe(4);
        expect(severityRank('Severe')).toBe(3);
        expect(severityRank('otra')).toBe(0);
        expect(severityRank(null)).toBe(0);
    });

    it('severityMeta y el comparator de ordenación', () => {
        expect(severityMeta('Extreme')).toEqual({ emoji: '🔴', label: 'Nivel Rojo' });
        expect(severityMeta('zz')).toEqual({ emoji: '?', label: 'zz' });
        const arr = [{ severity: 'Moderate' }, { severity: 'Extreme' }, { severity: 'Minor' }];
        arr.sort(compareSeverityDesc);
        expect(arr.map(a => a.severity)).toEqual(['Extreme', 'Moderate', 'Minor']);
    });

    it('tiene color de pill para cada nombre en español', () => {
        for (const nombre of Object.values(SEVERITY_ES)) {
            expect(SEVERITY_PILL_COLORS[nombre]).toBeDefined();
            expect(SEVERITY_PILL_COLORS[nombre]).toHaveLength(2);
        }
        expect(SEVERITY_META.Minor.label).toBe('Nivel Verde');
    });
});
