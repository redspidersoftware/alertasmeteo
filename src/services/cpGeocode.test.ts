import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const CACHE_KEY = 'meteoalerta-cp-coords';

const jsonResponse = (body: unknown, ok = true, status = 200): Response =>
    ({ ok, status, json: async () => body }) as Response;

const load = async () => {
    vi.resetModules();
    return import('./cpGeocode');
};

describe('cpGeocode', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('geocodifica códigos pendientes, deduplica y notifica progreso', async () => {
        const { geocodePostalCodes } = await load();
        const fetchMock = vi.fn().mockImplementation(async (url: string) => {
            const cp = url.split('/').pop();
            return jsonResponse({
                places: [{ latitude: cp === '28001' ? '40.41' : '41.38', longitude: cp === '28001' ? '-3.7' : '2.17' }],
            });
        });
        vi.stubGlobal('fetch', fetchMock);
        const progress = vi.fn();

        const result = await geocodePostalCodes(['28001', '08001', '28001', ''], progress);

        expect(result).toEqual({
            '28001': { lat: 40.41, lng: -3.7 },
            '08001': { lat: 41.38, lng: 2.17 },
        });
        expect(fetchMock).toHaveBeenCalledTimes(2);
        expect(progress).toHaveBeenCalledWith(0, 2);
        expect(progress).toHaveBeenLastCalledWith(2, 2);
        expect(JSON.parse(localStorage.getItem(CACHE_KEY)!)).toEqual(result);
    });

    it('sirve del caché los CP ya resueltos sin volver a pedirlos', async () => {
        localStorage.setItem(CACHE_KEY, JSON.stringify({ '28001': { lat: 40.4, lng: -3.7 } }));
        const { geocodePostalCodes } = await load();
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);
        const progress = vi.fn();

        const result = await geocodePostalCodes(['28001'], progress);

        expect(result).toEqual({ '28001': { lat: 40.4, lng: -3.7 } });
        expect(fetchMock).not.toHaveBeenCalled();
        expect(progress).toHaveBeenCalledWith(1, 1);
    });

    it('cachea los 404 y los reintenta en la siguiente llamada', async () => {
        const { geocodePostalCodes } = await load();
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(jsonResponse({}, false, 404))
            .mockResolvedValueOnce(jsonResponse({ places: [{ latitude: '40', longitude: '-3' }] }));
        vi.stubGlobal('fetch', fetchMock);

        expect(await geocodePostalCodes(['99999'])).toEqual({});
        expect(JSON.parse(localStorage.getItem(CACHE_KEY)!)).toEqual({ '99999': null });

        expect(await geocodePostalCodes(['99999'])).toEqual({ '99999': { lat: 40, lng: -3 } });
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('ignora respuestas sin coordenadas válidas', async () => {
        const { geocodePostalCodes } = await load();
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(jsonResponse({ places: [] }))
            .mockResolvedValueOnce(jsonResponse({ places: [{ latitude: 'x', longitude: 'y' }] }))
            .mockResolvedValueOnce(jsonResponse({}));
        vi.stubGlobal('fetch', fetchMock);

        expect(await geocodePostalCodes(['11111', '22222', '33333'])).toEqual({});
        expect(JSON.parse(localStorage.getItem(CACHE_KEY)!)).toEqual({
            '11111': null, '22222': null, '33333': null,
        });
    });

    it('tolera errores HTTP y de red sin cachear el CP', async () => {
        const { geocodePostalCodes } = await load();
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(jsonResponse({}, false, 500))
            .mockRejectedValueOnce(new Error('offline'));
        vi.stubGlobal('fetch', fetchMock);

        expect(await geocodePostalCodes(['44444', '55555'])).toEqual({});
        expect(JSON.parse(localStorage.getItem(CACHE_KEY)!)).toEqual({});
    });

    it('respeta la señal de cancelación', async () => {
        const { geocodePostalCodes } = await load();
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);
        const controller = new AbortController();
        controller.abort();

        const result = await geocodePostalCodes(['28001', '08001'], undefined, controller.signal);
        expect(result).toEqual({});
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('tolera caché corrupta y errores al guardar', async () => {
        localStorage.setItem(CACHE_KEY, '{no-json');
        const { geocodePostalCodes } = await load();
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
            jsonResponse({ places: [{ latitude: '40', longitude: '-3' }] }),
        ));
        const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('quota');
        });

        const result = await geocodePostalCodes(['28001']);
        expect(result).toEqual({ '28001': { lat: 40, lng: -3 } });
        expect(setItem).toHaveBeenCalled();
    });

    it('guarda la caché por lotes cuando hay más de 20 CPs', async () => {
        const { geocodePostalCodes } = await load();
        const cps = Array.from({ length: 21 }, (_, i) => String(10000 + i));
        vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string) => {
            const cp = url.split('/').pop()!;
            return jsonResponse({ places: [{ latitude: cp, longitude: cp }] });
        }));
        const setItem = vi.spyOn(Storage.prototype, 'setItem');

        const result = await geocodePostalCodes(cps);

        expect(Object.keys(result)).toHaveLength(21);
        // Guardado intermedio (20) + guardado final
        expect(setItem.mock.calls.length).toBeGreaterThanOrEqual(2);
    });
});
