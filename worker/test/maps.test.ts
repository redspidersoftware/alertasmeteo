import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/env';

vi.mock('@supabase/supabase-js', () => ({
    createClient: () => ({
        from: () => ({
            select: () => ({
                eq: () => ({
                    single: async () => ({ data: null, error: null }),
                }),
            }),
        }),
    }),
}));

import { fetchAemetFullPrediction, normalizeAemetApiKey } from '../src/maps';

const env: Env = {
    SUPABASE_URL: 'http://127.0.0.1:9',
    SUPABASE_SERVICE_ROLE_KEY: 'test',
    AEMET_API_KEY: 'clave-sin-comillas',
    TELEGRAM_BOT_TOKEN: '',
    TELEGRAM_CHAT_ID: '',
    GMAIL_USER: '',
    GMAIL_PASS: '',
    VAPID_PUBLIC_KEY: '',
    VAPID_PRIVATE_KEY: '',
};

describe('normalizeAemetApiKey', () => {
    it('quita espacios y comillas envolventes', () => {
        expect(normalizeAemetApiKey('  "eyJ.clave.firma"  ')).toBe('eyJ.clave.firma');
        expect(normalizeAemetApiKey("'eyJ.clave.firma'")).toBe('eyJ.clave.firma');
        expect(normalizeAemetApiKey('""eyJ.clave.firma""')).toBe('eyJ.clave.firma');
    });

    it('deja intactas las claves sin comillas y tolera valores vacíos', () => {
        expect(normalizeAemetApiKey('eyJ.clave.firma')).toBe('eyJ.clave.firma');
        expect(normalizeAemetApiKey('')).toBe('');
        expect(normalizeAemetApiKey(undefined)).toBe('');
        expect(normalizeAemetApiKey('"')).toBe('"');
    });
});

describe('fetchAemetFullPrediction', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('envía la API key normalizada y descarga la predicción', async () => {
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(new Response(JSON.stringify({
                estado: 200,
                descripcion: 'exito',
                datos: 'https://datos.aemet.test/prediccion',
            }), { status: 200 }))
            .mockResolvedValueOnce(new Response('Prediccion nacional', { status: 200 }));
        vi.stubGlobal('fetch', fetchMock);

        const text = await fetchAemetFullPrediction({ ...env, AEMET_API_KEY: '"clave-con-comillas"' });

        expect(text).toBe('Prediccion nacional');
        expect(fetchMock).toHaveBeenCalledTimes(2);
        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe('https://opendata.aemet.es/opendata/api/prediccion/nacional/hoy');
        expect((init as RequestInit).headers).toEqual({ api_key: 'clave-con-comillas' });
        expect(fetchMock.mock.calls[1][0]).toBe('https://datos.aemet.test/prediccion');
    });

    it('propaga el error de AEMET cuando responde 401', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', {
            status: 401,
            statusText: 'Unauthorized',
        })));

        await expect(fetchAemetFullPrediction(env)).rejects.toThrow('AEMET API error: Unauthorized');
    });
});
