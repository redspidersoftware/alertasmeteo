import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/env';
import type { SupabaseRT } from '../src/config';

const state = vi.hoisted(() => ({
    store: new Map<string, string>(),
    readError: false as boolean | { message: string },
    upsertError: null as { message: string } | null,
    throwOnRead: false,
    throwOnWrite: false,
    upserts: [] as Array<{ key: string; value: string; description?: string }>,
    selectKeys: [] as string[],
}));

vi.mock('@supabase/supabase-js', () => ({
    createClient: () => makeClient(),
}));

vi.mock('../src/log', () => ({
    log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const makeClient = () => ({
    from: (_table: string) => ({
        select: (_cols: string) => ({
            eq: (_col: string, key: string) => ({
                maybeSingle: async () => {
                    state.selectKeys.push(key);
                    if (state.throwOnRead) throw new Error('sin conexión');
                    if (state.readError) return { data: null, error: state.readError };
                    if (!state.store.has(key)) return { data: null, error: null };
                    return { data: { value: state.store.get(key) }, error: null };
                },
            }),
        }),
        upsert: async (row: { key: string; value: string; description?: string }) => {
            if (state.throwOnWrite) throw new Error('sin conexión');
            if (state.upsertError) return { error: state.upsertError };
            state.store.set(row.key, row.value);
            state.upserts.push(row);
            return { error: null };
        },
    }),
});

import { cfgGet, cfgSet, FAIL_ALERT_THRESHOLD, ALERTS_LOCK_KEY } from '../src/config';
import { runAlertsCheck, recordCronResult } from '../src/alerts-check';

const env: Env = {
    SUPABASE_URL: 'http://127.0.0.1:9',
    SUPABASE_SERVICE_ROLE_KEY: 'test',
    AEMET_API_KEY: '',
    TELEGRAM_BOT_TOKEN: '',
    TELEGRAM_CHAT_ID: '',
    GMAIL_USER: '',
    GMAIL_PASS: '',
    VAPID_PUBLIC_KEY: '',
    VAPID_PRIVATE_KEY: '',
};

const fakeSupabase = makeClient() as unknown as SupabaseRT;

describe('cfgGet / cfgSet', () => {
    beforeEach(() => {
        state.store.clear();
        state.readError = false;
        state.upsertError = null;
        state.throwOnRead = false;
        state.throwOnWrite = false;
        state.upserts = [];
        state.selectKeys = [];
        vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    it('lee valores sin comillas y devuelve cadena vacía si no hay fila', async () => {
        state.store.set('clave', '"valor"');
        expect(await cfgGet(fakeSupabase, 'clave')).toBe('valor');
        expect(await cfgGet(fakeSupabase, 'inexistente')).toBe('');
    });

    it('devuelve null si la lectura falla o lanza', async () => {
        state.readError = { message: 'db caída' };
        expect(await cfgGet(fakeSupabase, 'clave')).toBeNull();

        state.readError = false;
        state.throwOnRead = true;
        expect(await cfgGet(fakeSupabase, 'clave')).toBeNull();
    });

    it('escribe con descripción y devuelve true', async () => {
        expect(await cfgSet(fakeSupabase, 'k', 'v', 'desc')).toBe(true);
        expect(state.upserts).toEqual([{ key: 'k', value: 'v', description: 'desc' }]);

        expect(await cfgSet(fakeSupabase, 'k2', 'v2')).toBe(true);
        expect(state.upserts[1]).toEqual({ key: 'k2', value: 'v2' });
    });

    it('devuelve false si la escritura falla o lanza', async () => {
        state.upsertError = { message: 'rls' };
        expect(await cfgSet(fakeSupabase, 'k', 'v')).toBe(false);

        state.upsertError = null;
        state.throwOnWrite = true;
        expect(await cfgSet(fakeSupabase, 'k', 'v')).toBe(false);
    });
});

describe('recordCronResult', () => {
    beforeEach(() => {
        state.store.clear();
        state.readError = false;
        state.upsertError = null;
        state.throwOnRead = false;
        state.throwOnWrite = false;
        state.upserts = [];
        vi.spyOn(console, 'log').mockImplementation(() => {});
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    it('resetea el contador cuando la ejecución se recupera', async () => {
        state.store.set('fail_count', '4');

        await recordCronResult(fakeSupabase, env, {
            scope: 'alerts', counterKey: 'fail_count', ok: true,
        });

        expect(state.store.get('fail_count')).toBe('0');
        expect(state.upserts).toHaveLength(1);
    });

    it('no escribe si ya estaba a cero y la ejecución va bien', async () => {
        await recordCronResult(fakeSupabase, env, {
            scope: 'alerts', counterKey: 'fail_count', ok: true,
        });

        expect(state.upserts).toEqual([]);
    });

    it('incrementa el contador de fallos consecutivos', async () => {
        state.store.set('fail_count', '1');

        await recordCronResult(fakeSupabase, env, {
            scope: 'alerts', counterKey: 'fail_count', ok: false, error: 'timeout',
        });

        expect(state.store.get('fail_count')).toBe('2');
        expect(state.upserts).toHaveLength(1);
    });

    it('avisa al llegar al umbral de fallos consecutivos', async () => {
        state.store.set('fail_count', String(FAIL_ALERT_THRESHOLD - 1));

        await recordCronResult(fakeSupabase, env, {
            scope: 'alerts', counterKey: 'fail_count', ok: false, error: 'timeout',
        });

        expect(state.store.get('fail_count')).toBe(String(FAIL_ALERT_THRESHOLD));
        // Sin canales configurados solo registra el aviso, sin lanzar
        expect(state.upserts).toHaveLength(1);
    });

    it('avisa en cada múltiplo de 12 y no entre medias', async () => {
        state.store.set('fail_count', '10');

        await recordCronResult(fakeSupabase, env, {
            scope: 'alerts', counterKey: 'fail_count', ok: false, error: 'x',
        });
        expect(state.store.get('fail_count')).toBe('11');

        await recordCronResult(fakeSupabase, env, {
            scope: 'alerts', counterKey: 'fail_count', ok: false, error: 'x',
        });
        expect(state.store.get('fail_count')).toBe('12');
    });

    it('avisa inmediatamente si no puede persistir el contador', async () => {
        state.readError = { message: 'db caída' };

        await recordCronResult(fakeSupabase, env, {
            scope: 'alerts', counterKey: 'fail_count', ok: false, error: 'timeout',
        });

        expect(state.upserts).toEqual([]);
    });
});

describe('runAlertsCheck: lock del cron', () => {
    beforeEach(() => {
        state.store.clear();
        state.readError = false;
        state.upsertError = null;
        state.throwOnRead = false;
        state.throwOnWrite = false;
        state.upserts = [];
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.spyOn(console, 'log').mockImplementation(() => {});
    });

    it('se salta la ejecución si el lock anterior sigue vigente', async () => {
        state.store.set(ALERTS_LOCK_KEY, String(Date.now() + 60_000));

        await runAlertsCheck(env);

        expect(state.selectKeys).toContain(ALERTS_LOCK_KEY);
        expect(state.upserts).toEqual([]);
    });

    it('envía la API key de AEMET normalizada (sin comillas)', async () => {
        state.store.set(ALERTS_LOCK_KEY, '0');
        const fetchMock = vi.fn().mockResolvedValue(new Response('error', { status: 500 }));
        vi.stubGlobal('fetch', fetchMock);

        await runAlertsCheck({ ...env, AEMET_API_KEY: '"clave-entre-comillas"' });

        const [, init] = fetchMock.mock.calls[0];
        expect((init as RequestInit).headers).toEqual({ api_key: 'clave-entre-comillas' });
    });

    it('no lanza si el lock está libre y el chequeo falla', async () => {
        state.store.set(ALERTS_LOCK_KEY, '0');
        // AEMET responde 500: handleAlerts falla, pero el cron registra el fallo y libera el lock.
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('error', { status: 500 })));

        await expect(runAlertsCheck(env)).resolves.toBeUndefined();

        const lockUpserts = state.upserts.filter(u => u.key === ALERTS_LOCK_KEY);
        expect(lockUpserts.at(-1)?.value).toBe('0');
        expect(state.store.get('alerts_check_fail_count')).toBe('1');
    });
});
