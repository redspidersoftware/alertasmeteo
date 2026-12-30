import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAlerts, getNationalPrediction } from './aemet';

const jsonResponse = (body: unknown, ok = true, status = 200): Response =>
    ({ ok, status, json: async () => body }) as Response;

describe('aemet service', () => {
    beforeEach(() => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.unstubAllEnvs();
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    it('getAlerts mapea filas de Supabase (severidades, polígonos y valores por defecto)', async () => {
        const fetchMock = vi.fn().mockResolvedValue(jsonResponse({
            success: true,
            alerts: [
                {
                    id: 'db-1', aemet_id: 'a1', event: 'Lluvias', severity: 'Extreme',
                    area_desc: 'Madrid', expires: '2026-12-31T10:00:00Z', effective: null,
                    sent: '2026-12-30T10:00:00Z', headline: 'Titular', description: 'Desc',
                    instruction: 'Inst', raw_json: { language: 'en', polygon: 'POLY' },
                },
                {
                    id: 'db-2', aemet_id: '', event: '', severity: 'Severe',
                    area_desc: '', expires: '', effective: null, sent: '',
                    headline: null, description: null, instruction: null,
                    raw_json: { polygons: ['P1', 'P2'] },
                },
                {
                    id: 'db-3', aemet_id: 'a3', event: 'Viento', severity: 'Moderate',
                    area_desc: 'Costa', expires: '2026-12-31T12:00:00Z', effective: null,
                    sent: '', headline: null, description: null, instruction: null,
                    raw_json: { polygon: ['A', 'B'] },
                },
                {
                    id: 'db-4', aemet_id: 'a4', event: 'Nieve', severity: 'Minor',
                    area_desc: 'Pirineo', expires: '', effective: null, sent: '',
                    headline: null, description: null, instruction: null,
                    raw_json: null,
                },
                {
                    id: 'db-5', aemet_id: 'a5', event: 'Otro', severity: 'desconocida',
                    area_desc: 'Zona', expires: '', effective: null, sent: '',
                    headline: null, description: null, instruction: null,
                    raw_json: { polygons: [] },
                },
            ],
        }));
        vi.stubGlobal('fetch', fetchMock);

        const alerts = await getAlerts();

        expect(fetchMock).toHaveBeenCalledWith(
            'https://aemet-supabase-service.alertasmeteo.workers.dev/api/alerts',
        );
        expect(alerts).toHaveLength(5);
        expect(alerts[0]).toMatchObject({
            id: 'a1', event: 'Lluvias', severity: 'red', headline: 'Titular',
            description: 'Desc', instruction: 'Inst', area: 'Madrid', language: 'en',
        });
        expect((alerts[0]!.raw.area as { polygon?: string }).polygon).toBe('POLY');
        expect(alerts[1]).toMatchObject({
            id: 'db-2', event: 'Desconocido', severity: 'orange', language: 'es-ES',
        });
        expect(alerts[1]!.raw.area).toEqual([
            { areaDesc: '', polygon: 'P1' },
            { areaDesc: '', polygon: 'P2' },
        ]);
        expect(alerts[2]!.severity).toBe('yellow');
        expect(alerts[2]!.raw.area).toEqual([
            { areaDesc: 'Costa', polygon: 'A' },
            { areaDesc: 'Costa', polygon: 'B' },
        ]);
        expect(alerts[3]!.severity).toBe('green');
        expect((alerts[3]!.raw.area as { polygon?: string }).polygon).toBe('');
        expect(alerts[4]!.severity).toBe('unknown');
    });

    it('getAlerts lanza si el Worker responde HTTP no OK', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({}, false, 503)));

        await expect(getAlerts()).rejects.toThrow('HTTP 503');
    });

    it('getAlerts lanza si la respuesta no es válida', async () => {
        const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ success: false }));
        vi.stubGlobal('fetch', fetchMock);
        await expect(getAlerts()).rejects.toThrow('respuesta inválida');

        fetchMock.mockResolvedValue(jsonResponse({ success: true }));
        await expect(getAlerts()).rejects.toThrow('respuesta inválida');
    });

    it('getAlerts propaga errores de red', async () => {
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
        await expect(getAlerts()).rejects.toThrow('offline');
    });

    it('getNationalPrediction parsea el texto completo de AEMET', async () => {
        const text = [
            'DÍA 04 DE MARZO DE 2026',
            'VÁLIDA PARA EL MIÉRCOLES 4',
            'A.- FENÓMENOS SIGNIFICATIVOS',
            'Tormentas fuertes',
            'B.- PREDICCIÓN',
            'Situación estable.',
            'Temperaturas',
            'Máximas en descenso.',
            'Soplará viento',
            'Del norte.',
        ].join('\n');
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ success: true, text })));

        const pred = await getNationalPrediction();

        expect(pred).not.toBeNull();
        expect(pred!.id).toMatch(/^national-\d+$/);
        expect(pred!.elaborated).toBe('DÍA 04 DE MARZO DE 2026');
        expect(pred!.validity).toBe('VÁLIDA PARA EL MIÉRCOLES 4');
        expect(pred!.significantPhenomena).toBe('Tormentas fuertes');
        expect(pred!.generalPrediction).toBe('Situación estable.');
        expect(pred!.temperatures).toContain('Máximas en descenso.');
        expect(pred!.wind).toContain('Del norte.');
    });

    it('getNationalPrediction tolera texto sin secciones opcionales', async () => {
        const text = 'B.- PREDICCIÓN\nSolo predicción general.';
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ success: true, text })));

        const pred = await getNationalPrediction();
        expect(pred).not.toBeNull();
        expect(pred!.elaborated).toBe('');
        expect(pred!.validity).toBe('');
        expect(pred!.significantPhenomena).toBe('');
        expect(pred!.generalPrediction).toBe('Solo predicción general.');
        expect(pred!.temperatures).toBe('');
        expect(pred!.wind).toBe('');

        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ success: true, text: 'sin marcadores' })));
        const empty = await getNationalPrediction();
        expect(empty!.generalPrediction).toBe('');
    });

    it('getNationalPrediction devuelve null ante errores HTTP o de red', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
            jsonResponse({ success: false, message: 'AEMET caída' }, false, 500),
        ));
        expect(await getNationalPrediction()).toBeNull();

        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ success: true })));
        expect(await getNationalPrediction()).toBeNull();

        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network')));
        expect(await getNationalPrediction()).toBeNull();
    });

    it('modo mock devuelve alertas y predicción simuladas', async () => {
        vi.useFakeTimers();
        vi.stubEnv('VITE_USE_MOCK', 'true');
        vi.resetModules();

        const mod = await import('./aemet');
        const alertsPromise = mod.getAlerts();
        await vi.advanceTimersByTimeAsync(1000);
        const alerts = await alertsPromise;
        expect(alerts).toHaveLength(4);
        expect(alerts.some((a) => a.language === 'en')).toBe(true);

        const predPromise = mod.getNationalPrediction();
        await vi.advanceTimersByTimeAsync(800);
        const pred = await predPromise;
        expect(pred?.id).toBe('mock-national');
        expect(pred?.temperatures).toContain('Temperaturas');
    });
});
