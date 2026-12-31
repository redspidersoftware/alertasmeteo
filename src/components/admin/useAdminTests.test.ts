import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useAdminTests } from './useAdminTests';
import { useAdminLoaders } from './useAdminLoaders';
import { useTestSelects } from './useTestSelects';
import type { AdminUser, WeatherAlert } from './types';

const alerts: WeatherAlert[] = [
    { id: 'id-1', aemet_id: 'AEMET-1', event: 'Lluvias', severity: 'red', area_desc: 'Madrid' },
];
const users: AdminUser[] = [
    {
        id: 'u-1', name: 'Ana', email: 'ana@example.com', phone: null, postalCode: '28001',
        language: 'es', isVerified: true, createdAt: '2026-01-01', preferredSeverities: [], preferredEventTypes: [],
    },
];

const makeHook = (overrides: Partial<Parameters<typeof useAdminTests>[0]> = {}) => {
    const callWorker = overrides.callWorker ?? vi.fn();
    const callApi = overrides.callApi ?? vi.fn();
    const fetchActiveAlerts = overrides.fetchActiveAlerts ?? vi.fn();
    return renderHook(() => {
        const loaders = useAdminLoaders();
        const testSel = useTestSelects();
        const tests = useAdminTests({
            callWorker, callApi, fetchActiveAlerts,
            alerts: overrides.alerts ?? alerts,
            users: overrides.users ?? users,
            testSel, loaders,
        });
        return { loaders, testSel, tests };
    });
};

describe('useAdminTests', () => {
    it('loadWorkerData carga alertas, usuarios y predicción y preselecciona los selects', async () => {
        const callWorker = vi.fn().mockImplementation(async (body: Record<string, unknown>) => {
            if (body.action === 'get-users') return { users: [{ id: 'w-1', email: 'w@example.com' }] };
            return { data: { text: 'Predicción nacional' } };
        });
        const fetchActiveAlerts = vi.fn().mockResolvedValue({ alerts });
        const { result } = makeHook({ callWorker, fetchActiveAlerts });

        await act(async () => { await result.current.tests.loadWorkerData(true); });

        expect(result.current.tests.workerAlerts).toEqual(alerts);
        expect(result.current.tests.workerUsers).toEqual([{ id: 'w-1', email: 'w@example.com' }]);
        expect(result.current.tests.nationalPrediction).toBe('Predicción nacional');
        expect(result.current.tests.workerError).toBeNull();
        expect(result.current.loaders.isFresh('tests')).toBe(true);
        expect(result.current.testSel.values).toMatchObject({
            'info-id': 'AEMET-1',
            'email-id': 'AEMET-1',
            'push-id': 'AEMET-1',
            'email-to': 'w@example.com',
            'map-to': 'w@example.com',
            'push-user': 'w-1',
        });
    });

    it('loadWorkerData usa fallbacks locales y avisa si fallan todas las fuentes', async () => {
        const callWorker = vi.fn().mockRejectedValue(new Error('sin worker'));
        const fetchActiveAlerts = vi.fn().mockRejectedValue(new Error('sin alertas'));
        const { result } = makeHook({ callWorker, fetchActiveAlerts, alerts: [], users: [] });

        await act(async () => { await result.current.tests.loadWorkerData(true); });
        expect(result.current.tests.workerError).toContain('No se pudieron cargar los datos de tests');
        expect(result.current.loaders.isFresh('tests')).toBe(false);

        // Con alertas/usuarios locales, aunque fallen las fuentes, sí hay datos
        const callWorker2 = vi.fn().mockImplementation(async () => {
            throw new Error('worker caído');
        });
        const { result: r2 } = makeHook({ callWorker: callWorker2, fetchActiveAlerts });
        await act(async () => { await r2.current.tests.loadWorkerData(true); });
        expect(r2.current.tests.workerAlerts).toEqual(alerts);
        expect(r2.current.tests.workerUsers).toEqual([{ id: 'u-1', email: 'ana@example.com' }]);
        expect(r2.current.tests.nationalPrediction).toContain('Error');
        expect(r2.current.loaders.isFresh('tests')).toBe(true);
    });

    it('runTest detecta imágenes y errores internos', async () => {
        const callWorker = vi.fn()
            .mockResolvedValueOnce({ success: true, data: { imageUrl: 'https://img.test/mapa.png' } })
            .mockResolvedValueOnce({ success: true, data: { success: false, message: 'fallo interno' } })
            .mockResolvedValueOnce({ success: true, data: { ok: true } });
        const { result } = makeHook({ callWorker });

        await act(async () => { await result.current.tests.runTest('mapa', '/test-map', undefined, true); });
        expect(result.current.tests.testResult.mapa).toEqual({ loading: false, ok: true, msg: 'https://img.test/mapa.png' });

        await act(async () => { await result.current.tests.runTest('email', '/test-email'); });
        expect(result.current.tests.testResult.email?.ok).toBe(false);
        expect(result.current.tests.testResult.email?.msg).toContain('fallo interno');

        await act(async () => { await result.current.tests.runTest('simple', '/test-simple'); });
        expect(result.current.tests.testResult.simple?.ok).toBe(true);
    });

    it('runTest captura excepciones de red', async () => {
        const callWorker = vi.fn().mockRejectedValue(new Error('timeout'));
        const { result } = makeHook({ callWorker });

        await act(async () => { await result.current.tests.runTest('x', '/test-x'); });
        expect(result.current.tests.testResult.x).toMatchObject({ loading: false, ok: false });
        expect(result.current.tests.testResult.x?.msg).toContain('timeout');
    });

    it('runSupabaseConnTest y runAemetConnTest marcan ok y error', async () => {
        const callApi = vi.fn()
            .mockResolvedValueOnce({ users: [{}, {}], stats: { verified: 1 } })
            .mockRejectedValueOnce(new Error('postgres caído'));
        const callWorker = vi.fn()
            .mockResolvedValueOnce({ success: true, data: { success: true, text: 'predicción' } })
            .mockResolvedValueOnce({ success: false, data: { success: false, message: 'clave inválida' } });
        const { result } = makeHook({ callApi, callWorker });

        await act(async () => { await result.current.tests.runSupabaseConnTest(); });
        expect(result.current.tests.testResult['supabase-conn']?.ok).toBe(true);
        expect(result.current.tests.testResult['supabase-conn']?.msg).toContain('Total usuarios: 2');

        await act(async () => { await result.current.tests.runSupabaseConnTest(); });
        expect(result.current.tests.testResult['supabase-conn']?.ok).toBe(false);
        expect(result.current.tests.testResult['supabase-conn']?.msg).toContain('postgres caído');

        await act(async () => { await result.current.tests.runAemetConnTest(); });
        expect(result.current.tests.testResult['aemet-conn']?.ok).toBe(true);
        expect(result.current.tests.testResult['aemet-conn']?.msg).toContain('10 caracteres');

        await act(async () => { await result.current.tests.runAemetConnTest(); });
        expect(result.current.tests.testResult['aemet-conn']?.ok).toBe(false);
        expect(result.current.tests.testResult['aemet-conn']?.msg).toContain('clave inválida');
    });

    it('resetTests limpia resultados, listas y errores', async () => {
        const callWorker = vi.fn().mockResolvedValue({ success: true, data: { ok: true } });
        const fetchActiveAlerts = vi.fn().mockResolvedValue({ alerts });
        const { result } = makeHook({ callWorker, fetchActiveAlerts });

        await act(async () => { await result.current.tests.loadWorkerData(true); });
        act(() => { result.current.tests.resetTests(); });

        expect(result.current.tests.testResult).toEqual({});
        expect(result.current.tests.workerAlerts).toEqual([]);
        expect(result.current.tests.workerUsers).toEqual([]);
        expect(result.current.tests.nationalPrediction).toBe('Cargando...');
    });
});
