import { describe, expect, it } from 'vitest';
import type { AlertRow } from '../src/types';
import { filterHighestSeverityAlerts, matchesPreferredPhenomena } from '../src/notifications';

const alert = (overrides: Partial<AlertRow> & { event: string; severity: string; area_desc: string }): AlertRow => ({
    aemet_id: 'a1',
    effective: '2026-12-30T10:00:00Z',
    expires: '2026-12-30T20:00:00Z',
    ...overrides,
});

describe('deduplicación de avisos por fenómeno y zona', () => {
    it('agrupa el mismo fenómeno+zona y conserva la gravedad más alta', () => {
        const alerts = [
            alert({ aemet_id: 'mod', event: 'Aviso de viento de nivel amarillo', severity: 'Moderate', area_desc: 'Madrid' }),
            alert({ aemet_id: 'ext', event: 'Viento', severity: 'Extreme', area_desc: 'Madrid' }),
            alert({ aemet_id: 'sev', event: 'Aviso de viento de nivel naranja', severity: 'Severe', area_desc: 'Madrid' }),
        ];

        const result = filterHighestSeverityAlerts(alerts);
        expect(result).toHaveLength(1);
        expect(result[0]!.aemet_id).toBe('ext');
    });

    it('no sustituye una alerta grave por otra menos grave posterior', () => {
        const alerts = [
            alert({ aemet_id: 'sev', event: 'Aviso de lluvias de nivel naranja', severity: 'Severe', area_desc: 'Valencia' }),
            alert({ aemet_id: 'mod', event: 'Aviso de lluvias de nivel amarillo', severity: 'Moderate', area_desc: 'Valencia' }),
        ];

        const result = filterHighestSeverityAlerts(alerts);
        expect(result).toHaveLength(1);
        expect(result[0]!.aemet_id).toBe('sev');
    });

    it('mantiene separadas las alertas de zonas distintas', () => {
        const alerts = [
            alert({ aemet_id: 'm', event: 'Nieve', severity: 'Severe', area_desc: 'Madrid' }),
            alert({ aemet_id: 'p', event: 'Nieve', severity: 'Moderate', area_desc: 'Pirineo' }),
        ];

        expect(filterHighestSeverityAlerts(alerts).map(a => a.aemet_id)).toEqual(['m', 'p']);
    });

    it('tolera eventos vacíos y gravedades desconocidas', () => {
        const alerts = [
            alert({ aemet_id: 'a', event: '', severity: 'desconocida', area_desc: 'Zona' }),
            alert({ aemet_id: 'b', event: 'Aviso', severity: 'Minor', area_desc: 'Zona' }),
        ];

        expect(filterHighestSeverityAlerts(alerts)).toHaveLength(1);
        expect(filterHighestSeverityAlerts([])).toEqual([]);
    });

    it('es insensible a mayúsculas y espacios en evento y zona', () => {
        const alerts = [
            alert({ aemet_id: 'a', event: '  VIENTO  ', severity: 'Minor', area_desc: 'Madrid ' }),
            alert({ aemet_id: 'b', event: 'viento', severity: 'Severe', area_desc: 'madrid ' }),
        ];

        expect(filterHighestSeverityAlerts(alerts).map(a => a.aemet_id)).toEqual(['b']);
    });
});

describe('preferencias de fenómenos', () => {
    it('acepta nieblas y la preferencia antigua visibilidad', () => {
        expect(matchesPreferredPhenomena('Aviso de nieblas de nivel amarillo', ['nieblas'])).toBe(true);
        expect(matchesPreferredPhenomena('Aviso de nieblas de nivel amarillo', ['visibilidad'])).toBe(true);
    });

    it('descarta fenómenos no seleccionados y acepta listas vacías', () => {
        expect(matchesPreferredPhenomena('Aviso de nieblas de nivel amarillo', ['viento'])).toBe(false);
        expect(matchesPreferredPhenomena('Aviso de nieblas de nivel amarillo', [])).toBe(true);
        expect(matchesPreferredPhenomena('Aviso de nieblas de nivel amarillo', null)).toBe(true);
    });
});
