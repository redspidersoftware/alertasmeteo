import { describe, expect, it, vi } from 'vitest';
import {
    CRON_CONFIG_KEYS,
    isExpiredRateLimitKey,
    isRateLimitKey,
    listDashboardConfig,
    purgeExpiredRateLimitKeys,
    RATE_LIMIT_GRACE_MS,
    RATE_LIMIT_KEY_PREFIXES,
    readCronConfig,
} from '../src/config';
import type { SupabaseRT } from '../src/config';

interface Row { key: string; value: string }

function makeClient(opts: {
    rows?: Row[];
    selectError?: { message: string } | null;
    deleteError?: { message: string } | null;
    throwOnSelect?: boolean;
} = {}) {
    const state = {
        orFilters: [] as string[],
        inKeys: [] as string[],
        notFilters: [] as string[],
        deleted: [] as string[],
    };
    const rows = opts.rows ?? [];
    const makeSelect = () => {
        const chain: Record<string, unknown> = {
            or: async (filter: string) => {
                state.orFilters.push(filter);
                if (opts.throwOnSelect) throw new Error('sin conexión');
                return { data: rows, error: opts.selectError ?? null };
            },
            in: async (_col: string, keys: string[]) => {
                state.inKeys.push(...keys);
                if (opts.throwOnSelect) throw new Error('sin conexión');
                return { data: rows.filter(r => keys.includes(r.key)), error: opts.selectError ?? null };
            },
            not: (_col: string, _op: string, value: string) => {
                state.notFilters.push(value);
                return chain;
            },
            then: (resolve: (v: unknown) => void, reject?: (e: unknown) => void) => {
                if (opts.throwOnSelect) return Promise.reject(new Error('sin conexión')).then(resolve, reject);
                return Promise.resolve({
                    data: rows.filter(r => !state.notFilters.some(prefix => r.key.startsWith(prefix.replace(/%$/, '')))),
                    error: opts.selectError ?? null,
                }).then(resolve, reject);
            },
        };
        return chain;
    };
    const client = {
        from: () => ({
            select: () => makeSelect(),
            delete: () => ({
                in: async (_col: string, keys: string[]) => {
                    state.deleted.push(...keys);
                    return { error: opts.deleteError ?? null };
                },
            }),
        }),
    };
    return { client: client as unknown as SupabaseRT, state };
}

const NOW = 1_800_000_000_000;

describe('claves de rate-limit en app_config', () => {
    it('reconoce todos los prefijos gestionados', () => {
        for (const prefix of RATE_LIMIT_KEY_PREFIXES) {
            expect(isRateLimitKey(`${prefix}abc`)).toBe(true);
        }
        expect(isRateLimitKey('support_email')).toBe(false);
        expect(isRateLimitKey('admin_audit_log')).toBe(false);
    });

    it('detecta claves caducadas en todos los formatos', () => {
        // login: `n.hasta.ultimoFallo`
        expect(isExpiredRateLimitKey('login_fails_user_a', `5.${NOW - RATE_LIMIT_GRACE_MS - 1}.${NOW}`, NOW)).toBe(true);
        expect(isExpiredRateLimitKey('login_fails_user_a', `5.${NOW + 60_000}.${NOW}`, NOW)).toBe(false);
        expect(isExpiredRateLimitKey('login_fails_ip_a', `1.0.${NOW - RATE_LIMIT_GRACE_MS - 1}`, NOW)).toBe(true);
        expect(isExpiredRateLimitKey('login_fails_ip_a', `1.0.${NOW}`, NOW)).toBe(false);
        expect(isExpiredRateLimitKey('login_fails_ip_a', '0.0', NOW)).toBe(true);
        expect(isExpiredRateLimitKey('login_fails_ip_a', '1.0', NOW)).toBe(true); // legado sin fecha
        // ventanas `n:inicio`
        expect(isExpiredRateLimitKey('push_req_ip_1', `3:${NOW - RATE_LIMIT_GRACE_MS - 1}`, NOW)).toBe(true);
        expect(isExpiredRateLimitKey('push_req_ip_1', `3:${NOW - 1000}`, NOW)).toBe(false);
        expect(isExpiredRateLimitKey('sendmail_req_ip_1', '0:0', NOW)).toBe(true);
        expect(isExpiredRateLimitKey('deluser_fails_ab', '0', NOW)).toBe(true);
        // bloqueo de baja: timestamp hasta
        expect(isExpiredRateLimitKey('deluser_lock_ab', String(NOW - RATE_LIMIT_GRACE_MS - 1), NOW)).toBe(true);
        expect(isExpiredRateLimitKey('deluser_lock_ab', String(NOW + 60_000), NOW)).toBe(false);
        expect(isExpiredRateLimitKey('deluser_lock_ab', '0', NOW)).toBe(false);
    });

    it('purgeExpiredRateLimitKeys consulta por prefijos y solo borra las caducadas', async () => {
        const { client, state } = makeClient({
            rows: [
                { key: 'login_fails_user_old', value: `2.0.${NOW - RATE_LIMIT_GRACE_MS - 10}` },
                { key: 'login_fails_user_locked', value: `5.${NOW + 600_000}.${NOW}` },
                { key: 'push_req_ip_1', value: `2:${NOW - 10}` },
                { key: 'push_req_ip_2', value: `2:${NOW - RATE_LIMIT_GRACE_MS - 10}` },
                { key: 'sendmail_req_ip_3', value: '0:0' },
                { key: 'support_email', value: 'a@b.es' },
            ],
        });

        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const res = await purgeExpiredRateLimitKeys(client, NOW);
        warn.mockRestore();

        expect(res).toEqual({ scanned: 6, deleted: 3 });
        expect(state.deleted).toEqual(['login_fails_user_old', 'push_req_ip_2', 'sendmail_req_ip_3']);
        expect(state.orFilters[0]).toContain('key.like.login_fails_user_%');
        expect(state.orFilters[0]).toContain('key.like.deluser_lock_%');
    });

    it('purgeExpiredRateLimitKeys no borra nada si todo está vigente o hay error', async () => {
        const active = makeClient({ rows: [{ key: 'login_fails_user_x', value: `5.${NOW + 60_000}.${NOW}` }] });
        expect(await purgeExpiredRateLimitKeys(active.client, NOW)).toEqual({ scanned: 1, deleted: 0 });
        expect(active.state.deleted).toEqual([]);

        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const failing = makeClient({ selectError: { message: 'rls' } });
        expect(await purgeExpiredRateLimitKeys(failing.client, NOW)).toEqual({ scanned: 0, deleted: 0, error: 'rls' });

        const throwing = makeClient({ throwOnSelect: true });
        expect((await purgeExpiredRateLimitKeys(throwing.client, NOW)).error).toContain('sin conexión');

        const delFail = makeClient({
            rows: [{ key: 'push_req_ip_1', value: `2:${NOW - RATE_LIMIT_GRACE_MS - 10}` }],
            deleteError: { message: 'no delete' },
        });
        expect((await purgeExpiredRateLimitKeys(delFail.client, NOW)).error).toBe('no delete');
        warn.mockRestore();
    });

    it('readCronConfig pide solo las claves del cron y limpia comillas', async () => {
        const { client, state } = makeClient({
            rows: [
                { key: 'aemet_check_interval_minutes', value: '"20"' },
                { key: 'daily_forecast_time', value: '08:30' },
                { key: 'login_fails_user_x', value: '1.0.1' },
            ],
        });
        const res = await readCronConfig(client);
        expect(res).toEqual({
            ok: true,
            config: { aemet_check_interval_minutes: '20', daily_forecast_time: '08:30' },
        });
        expect(state.inKeys).toEqual([...CRON_CONFIG_KEYS]);
        expect(state.inKeys).not.toContain('login_fails_user_x');
    });

    it('readCronConfig devuelve ok=false si falla la lectura', async () => {
        const { client } = makeClient({ selectError: { message: 'db caída' } });
        expect(await readCronConfig(client)).toEqual({ ok: false, config: {} });

        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const throwing = makeClient({ throwOnSelect: true });
        expect(await readCronConfig(throwing.client)).toEqual({ ok: false, config: {} });
        warn.mockRestore();
    });

    it('listDashboardConfig excluye las claves de rate-limit', async () => {
        const { client, state } = makeClient({
            rows: [
                { key: 'support_email', value: 'a@b.es' },
                { key: 'login_fails_user_x', value: '1.0.1' },
                { key: 'push_req_ip_1', value: '1:1' },
                { key: 'deluser_lock_ab', value: '123' },
            ],
        });
        const res = await listDashboardConfig(client);
        expect(res.error).toBeNull();
        expect(res.data).toEqual([{ key: 'support_email', value: 'a@b.es' }]);
        expect(state.notFilters).toEqual(RATE_LIMIT_KEY_PREFIXES.map(p => `${p}%`));
    });

    it('listDashboardConfig devuelve error si falla la consulta', async () => {
        const { client } = makeClient({ selectError: { message: 'sin permisos' } });
        expect(await listDashboardConfig(client)).toEqual({ data: null, error: { message: 'sin permisos' } });

        const throwing = makeClient({ throwOnSelect: true });
        const res = await listDashboardConfig(throwing.client);
        expect(res.data).toBeNull();
        expect(res.error?.message).toContain('sin conexión');
    });
});
