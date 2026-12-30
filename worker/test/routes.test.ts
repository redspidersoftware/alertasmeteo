import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/env';
import type { WorkerCtx } from '../src/types';
import type { RouteCtx } from '../src/routes/types';
import { handleApiRoutes } from '../src/routes/api';
import { handleAuthRoutes } from '../src/routes/auth';
import { handleTestRoutes } from '../src/routes/tests';

const env: Env = {
    SUPABASE_URL: 'http://127.0.0.1:9',
    SUPABASE_SERVICE_ROLE_KEY: 'test',
    AEMET_API_KEY: '',
    TELEGRAM_BOT_TOKEN: '',
    TELEGRAM_CHAT_ID: '',
    GMAIL_USER: '',
    GMAIL_PASS: '',
    VAPID_PUBLIC_KEY: 'clave-publica',
    VAPID_PRIVATE_KEY: '',
};

const makeCtx = (path: string, init?: RequestInit): RouteCtx => {
    const url = new URL(path, 'https://alertasmeteo.test');
    const ctx: WorkerCtx = { waitUntil: vi.fn() };
    return {
        request: new Request(url, init),
        url,
        pathname: url.pathname,
        env,
        ctx,
        origin: url.origin,
        corsHeaders: { 'Access-Control-Allow-Origin': 'https://alertasmeteo.test' },
    };
};

const postJson = (path: string, body: unknown): RouteCtx =>
    makeCtx(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });

describe('rutas de API: validación de entrada', () => {
    it('/api/push-subscribe rechaza campos obligatorios ausentes', async () => {
        const res = await handleApiRoutes(postJson('/api/push-subscribe', { endpoint: 'https://push.test' }));
        expect(res).not.toBeNull();
        expect(res!.status).toBe(400);
        await expect(res!.json()).resolves.toEqual({ success: false, message: 'Missing fields' });
    });

    it('/api/push-subscribe rechaza endpoint no HTTPS o user_id no UUID', async () => {
        const base = {
            endpoint: 'https://push.test/sub',
            p256dh: 'p256dh',
            auth: 'auth',
            user_id: '123e4567-e89b-12d3-a456-426614174000',
        };

        const badEndpoint = await handleApiRoutes(postJson('/api/push-subscribe', { ...base, endpoint: 'http://push.test' }));
        expect(badEndpoint!.status).toBe(400);
        await expect(badEndpoint!.json()).resolves.toEqual({ success: false, message: 'Invalid payload' });

        const badUser = await handleApiRoutes(postJson('/api/push-subscribe', { ...base, user_id: 'no-es-uuid' }));
        expect(badUser!.status).toBe(400);
        await expect(badUser!.json()).resolves.toEqual({ success: false, message: 'Invalid payload' });
    });

    it('/api/push-unsubscribe exige endpoint', async () => {
        const res = await handleApiRoutes(postJson('/api/push-unsubscribe', {}));
        expect(res!.status).toBe(400);
        await expect(res!.json()).resolves.toEqual({ success: false, message: 'Missing endpoint' });
    });

    it('/api/push-public-key devuelve la clave VAPID configurada', async () => {
        const res = await handleApiRoutes(makeCtx('/api/push-public-key'));
        expect(res!.status).toBe(200);
        await expect(res!.json()).resolves.toEqual({ publicKey: 'clave-publica' });
    });

    it('/api/save-postal-code valida campos requeridos', async () => {
        const res = await handleApiRoutes(postJson('/api/save-postal-code', { postal_code: '28001' }));
        expect(res).not.toBeNull();
        await expect(res!.json()).resolves.toEqual({ success: false, message: 'Faltan campos requeridos' });
    });

    it('devuelve null para rutas desconocidas', async () => {
        expect(await handleApiRoutes(makeCtx('/api/no-existe'))).toBeNull();
    });
});

describe('rutas de test: validación de parámetros', () => {
    it('/test-email exige id', async () => {
        const res = await handleTestRoutes(makeCtx('/test-email'));
        expect(res!.status).toBe(400);
        expect(await res!.text()).toContain('Missing id parameter');
    });

    it('/test-push exige email', async () => {
        const res = await handleTestRoutes(makeCtx('/test-push'));
        expect(res!.status).toBe(400);
        expect(await res!.text()).toContain('Missing email parameter');
    });

    it('/test-info exige id', async () => {
        const res = await handleTestRoutes(makeCtx('/test-info'));
        expect(res!.status).toBe(400);
        expect(await res!.text()).toContain('Missing id parameter');
    });

    it('/test-push-notification exige userId y alertId', async () => {
        const res = await handleTestRoutes(makeCtx('/test-push-notification'));
        expect(res!.status).toBe(400);
        expect(await res!.text()).toContain('Missing userId or alertId');
    });

    it('devuelve null para rutas desconocidas', async () => {
        expect(await handleTestRoutes(makeCtx('/no-existe'))).toBeNull();
    });
});

describe('rutas de auth: validación de entrada', () => {
    it('/api/send-recovery-email exige email', async () => {
        const res = await handleAuthRoutes(postJson('/api/send-recovery-email', {}));
        expect(res!.status).toBe(400);
        await expect(res!.json()).resolves.toEqual({ success: false, message: 'Email is required' });
    });

    it('devuelve null para rutas desconocidas', async () => {
        expect(await handleAuthRoutes(makeCtx('/otra-ruta'))).toBeNull();
    });
});
