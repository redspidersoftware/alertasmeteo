import { describe, expect, it } from 'vitest';
import { appDisplayUrl, appUrl, allowedOrigins, DEFAULT_APP_URL, DEFAULT_WORKER_URL, isAllowedOrigin, workerUrl } from '../src/origins';
import type { Env } from '../src/env';

describe('orígenes y URLs configurables', () => {
    it('usa producción por defecto y quita la barra final', () => {
        expect(appUrl()).toBe(DEFAULT_APP_URL);
        expect(workerUrl()).toBe(DEFAULT_WORKER_URL);
        expect(appDisplayUrl()).toBe('alertasmeteo.vercel.app');
        expect(appUrl({ APP_URL: 'https://preview.example.com/' } as Pick<Env, 'APP_URL'>)).toBe('https://preview.example.com');
        expect(workerUrl({ WORKER_URL: 'https://worker.example.com///' } as Pick<Env, 'WORKER_URL'>)).toBe('https://worker.example.com');
    });

    it('la lista blanca incluye los dominios base, APP_URL y CORS_ORIGINS', () => {
        const origins = allowedOrigins({
            APP_URL: 'https://preview.example.com/',
            WORKER_URL: 'https://worker.example.com',
            CORS_ORIGINS: 'https://extra.example.com, https://otro.example.com',
        });
        expect(origins.has(DEFAULT_APP_URL)).toBe(true);
        expect(origins.has(DEFAULT_WORKER_URL)).toBe(true);
        expect(origins.has('https://preview.example.com')).toBe(true);
        expect(origins.has('https://worker.example.com')).toBe(true);
        expect(origins.has('https://extra.example.com')).toBe(true);
        expect(origins.has('https://otro.example.com')).toBe(true);
        expect(origins.has('https://evil.example.com')).toBe(false);
    });

    it('isAllowedOrigin respeta CORS_ORIGINS y rechaza orígenes ajenos', () => {
        const env = { CORS_ORIGINS: 'https://preview.example.com' } as Pick<Env, 'CORS_ORIGINS'>;
        expect(isAllowedOrigin('https://preview.example.com', env)).toBe(true);
        expect(isAllowedOrigin('http://localhost:5173', env)).toBe(true);
        expect(isAllowedOrigin('https://evil.example.com', env)).toBe(false);
    });
});
