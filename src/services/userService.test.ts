import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    signUp: vi.fn(),
    invoke: vi.fn(),
    selectResults: [] as Array<{ data: unknown; error: unknown }>,
    updateResult: { data: null, error: null } as { data: unknown; error: { message: string } | null },
    updates: [] as Record<string, unknown>[],
    selects: [] as string[],
}));

vi.mock('../lib/supabase', () => ({
    supabase: {
        auth: { signUp: mocks.signUp },
        functions: { invoke: mocks.invoke },
        from: (table: string) => ({
            select: (cols: string) => {
                mocks.selects.push(`${table}:${cols}`);
                return {
                    eq: () => ({
                        single: () => Promise.resolve(mocks.selectResults.shift() ?? { data: null, error: null }),
                    }),
                };
            },
            update: (data: Record<string, unknown>) => {
                mocks.updates.push(data);
                return { eq: () => Promise.resolve(mocks.updateResult) };
            },
        }),
    },
}));

import { getUserProfile, saveUser, updateUser, validatePostalCode } from './userService';
import type { UserData } from '../types';

const user: UserData = {
    id: 'u1',
    email: 'user@example.com',
    name: 'Ana',
    phone: '600000000',
    postalCode: '28001',
    language: 'es',
};

describe('validatePostalCode', () => {
    it('acepta códigos postales españoles (provincias 01-52)', () => {
        expect(validatePostalCode('28001')).toBe(true);
        expect(validatePostalCode('01001')).toBe(true);
        expect(validatePostalCode('52001')).toBe(true);
        expect(validatePostalCode('08001')).toBe(true);
    });

    it('rechaza CP fuera de rango o mal formados', () => {
        expect(validatePostalCode('00000')).toBe(false);
        expect(validatePostalCode('53001')).toBe(false);
        expect(validatePostalCode('1234')).toBe(false);
        expect(validatePostalCode('123456')).toBe(false);
        expect(validatePostalCode('2800a')).toBe(false);
        expect(validatePostalCode('')).toBe(false);
        expect(validatePostalCode(' 28001')).toBe(false);
    });
});

describe('saveUser', () => {
    beforeEach(() => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        mocks.signUp.mockReset();
        mocks.invoke.mockReset();
        mocks.selectResults.length = 0;
        mocks.updates.length = 0;
        mocks.selects.length = 0;
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('registra al usuario con sus metadatos y preferencias por defecto', async () => {
        mocks.signUp.mockResolvedValue({ error: null });

        await saveUser(user, 'secreto');

        expect(mocks.signUp).toHaveBeenCalledWith({
            email: 'user@example.com',
            password: 'secreto',
            options: {
                emailRedirectTo: window.location.origin,
                data: {
                    name: 'Ana',
                    phone: '600000000',
                    postal_code: '28001',
                    language: 'es',
                    preferred_severities: ['yellow', 'orange', 'red', 'green'],
                    preferred_event_types: [],
                    daily_forecast: true,
                },
            },
        });
    });

    it('propaga el error de Supabase Auth', async () => {
        mocks.signUp.mockResolvedValue({ error: { message: 'Email ya registrado' } });

        await expect(saveUser(user, 'secreto')).rejects.toThrow('Email ya registrado');
        expect(console.error).toHaveBeenCalled();
    });
});

describe('getUserProfile', () => {
    beforeEach(() => {
        mocks.selectResults.length = 0;
        mocks.selects.length = 0;
    });

    it('devuelve null si no hay datos o hay error', async () => {
        mocks.selectResults.push({ data: null, error: { message: 'no rows' } });
        expect(await getUserProfile('u1')).toBeNull();

        mocks.selectResults.push({ data: null, error: null });
        expect(await getUserProfile('u1')).toBeNull();
    });

    it('mapea el perfil y aplica valores por defecto', async () => {
        mocks.selectResults.push({
            data: {
                id: 'u1', name: 'Ana', email: 'user@example.com', phone: '600000000',
                postal_code: '28001', language: 'es', is_verified: true,
                preferred_severities: null, preferred_event_types: null, daily_forecast: null,
            },
            error: null,
        });

        expect(await getUserProfile('u1')).toEqual({
            id: 'u1', name: 'Ana', email: 'user@example.com', phone: '600000000',
            postalCode: '28001', language: 'es', isVerified: true,
            preferredSeverities: ['yellow', 'orange', 'red', 'green'],
            preferredEventTypes: [],
            dailyForecast: true,
        });
        expect(mocks.selects).toEqual(['users:*']);
    });

    it('respeta las preferencias explícitas del usuario', async () => {
        mocks.selectResults.push({
            data: {
                id: 'u1', name: 'Ana', email: 'user@example.com', phone: '600000000',
                postal_code: '28001', language: 'en', is_verified: false,
                preferred_severities: ['red'], preferred_event_types: ['viento'], daily_forecast: false,
            },
            error: null,
        });

        const profile = await getUserProfile('u1');
        expect(profile?.preferredSeverities).toEqual(['red']);
        expect(profile?.preferredEventTypes).toEqual(['viento']);
        expect(profile?.dailyForecast).toBe(false);
    });
});

describe('updateUser', () => {
    beforeEach(() => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        mocks.invoke.mockReset();
        mocks.selectResults.length = 0;
        mocks.updates.length = 0;
        mocks.selects.length = 0;
        mocks.updateResult = { data: null, error: null };
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('actualiza solo los campos definidos y envía el correo de confirmación', async () => {
        mocks.selectResults.push({
            data: { name: 'Ana', email: 'user@example.com' },
            error: null,
        });
        mocks.invoke.mockResolvedValue({ data: { success: true }, error: null });

        await updateUser('u1', {
            name: 'Ana María',
            phone: '611111111',
            postalCode: '08001',
            language: 'en',
            preferredSeverities: ['orange'],
            preferredEventTypes: ['lluvia'],
            dailyForecast: false,
        });

        expect(mocks.updates).toEqual([{
            name: 'Ana María',
            phone: '611111111',
            postal_code: '08001',
            language: 'en',
            preferred_severities: ['orange'],
            preferred_event_types: ['lluvia'],
            daily_forecast: false,
        }]);
        expect(mocks.invoke).toHaveBeenCalledWith('send-confirmation', {
            body: {
                email: 'user@example.com',
                name: 'Ana',
                appUrl: window.location.origin,
                preferences: {
                    preferredSeverities: ['orange'],
                    preferredEventTypes: ['lluvia'],
                    dailyForecast: false,
                },
            },
        });
    });

    it('lanza si falla la actualización en la base de datos', async () => {
        mocks.updateResult = { data: null, error: { message: 'permiso denegado' } };

        await expect(updateUser('u1', { name: 'X' })).rejects.toThrow('permiso denegado');
        expect(console.error).toHaveBeenCalled();
    });

    it('no envía correo si no se encuentra el usuario final', async () => {
        mocks.selectResults.push({ data: null, error: null });

        await updateUser('u1', { dailyForecast: true });

        expect(mocks.updates).toEqual([{ daily_forecast: true }]);
        expect(mocks.invoke).not.toHaveBeenCalled();
    });

    it('no lanza si falla el envío de la confirmación', async () => {
        mocks.selectResults.push({ data: { name: 'Ana', email: 'user@example.com' }, error: null });
        mocks.invoke.mockResolvedValue({ data: null, error: { message: 'Edge caída' } });

        await updateUser('u1', { name: 'Ana' });

        expect(console.error).toHaveBeenCalled();
    });
});
