import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useAdminConfig, type ConfigDeps } from './useAdminConfig';
import { useAdminLoaders } from './useAdminLoaders';

const makeHook = (callWorker: ReturnType<typeof vi.fn>, notify: ReturnType<typeof vi.fn>) =>
    renderHook(() => {
        const loaders = useAdminLoaders();
        const config = useAdminConfig({
            callWorker: callWorker as unknown as ConfigDeps['callWorker'],
            notify: notify as unknown as ConfigDeps['notify'],
            loaders,
        });
        return { loaders, config };
    });

describe('useAdminConfig', () => {
    beforeEach(() => {
        sessionStorage.clear();
    });

    it('carga configuración, rellena el borrador y parsea la auditoría', async () => {
        const callWorker = vi.fn().mockResolvedValue({
            config: {
                telegram_summary_hours: '[9, 17]',
                telegram_summary_levels: '["red","orange"]',
                aemet_check_interval_minutes: '20',
                aemet_retry_delay_seconds: '3',
                daily_forecast_time: '08:30',
                support_email: 'soporte@example.com',
                admin_audit_log: JSON.stringify([{ t: '2026-01-01', who: 'admin', what: 'cambio' }]),
            },
        });
        const notify = vi.fn();
        const { result } = makeHook(callWorker, notify);

        await act(async () => { await result.current.config.loadConfig(true); });

        expect(result.current.config.cfg.daily_forecast_time).toBe('08:30');
        expect(result.current.config.cfgDraft).toEqual({
            tgHours: '9, 17',
            tgLevels: ['red', 'orange'],
            aemetInterval: '20',
            aemetRetry: '3',
            dailyTime: '08:30',
            supportEmail: 'soporte@example.com',
        });
        expect(result.current.config.auditRef.current).toHaveLength(1);
        expect(result.current.loaders.isFresh('config')).toBe(true);
        expect(result.current.config.cfgLoading).toBe(false);
        expect(notify).not.toHaveBeenCalled();
    });

    it('no pisa el borrador si hay campos sucios y muestra error si falla la carga', async () => {
        const callWorker = vi.fn()
            .mockResolvedValueOnce({ config: { daily_forecast_time: '08:00' } })
            .mockResolvedValueOnce({ config: { daily_forecast_time: '09:00' } })
            .mockRejectedValueOnce(new Error('sin red'));
        const notify = vi.fn();
        const { result } = makeHook(callWorker, notify);

        await act(async () => { await result.current.config.loadConfig(true); });
        act(() => {
            result.current.config.setCfgDraft(p => ({ ...p, dailyTime: '10:15' }));
            result.current.config.markDirty('dailyTime');
        });
        await act(async () => { await result.current.config.loadConfig(true); });

        expect(result.current.config.cfg.daily_forecast_time).toBe('09:00');
        expect(result.current.config.cfgDraft.dailyTime).toBe('10:15');
        expect(result.current.config.dirtyFields.has('dailyTime')).toBe(true);

        callWorker.mockRejectedValueOnce(new Error('sin red'));
        await act(async () => { await result.current.config.loadConfig(true); });
        expect(result.current.config.cfgError).toContain('sin red');
        expect(notify).toHaveBeenCalledWith('err', expect.stringContaining('sin red'));
    });

    it('saveRawConfig actualiza la clave y avisa del error', async () => {
        const callWorker = vi.fn().mockResolvedValueOnce({ success: true }).mockRejectedValueOnce(new Error('denegado'));
        const notify = vi.fn();
        const { result } = makeHook(callWorker, notify);

        let ok = false;
        await act(async () => { ok = await result.current.config.saveRawConfig('support_email', 'a@b.es'); });
        expect(ok).toBe(true);
        expect(result.current.config.cfg.support_email).toBe('a@b.es');

        let fail = true;
        await act(async () => { fail = await result.current.config.saveRawConfig('support_email', 'x@y.es'); });
        expect(fail).toBe(false);
        expect(result.current.config.cfg.support_email).toBe('a@b.es');
        expect(notify).toHaveBeenCalledWith('err', expect.stringContaining('denegado'));
    });

    it('saveConfigValues hace rollback de lo ya escrito si falla una clave', async () => {
        const callWorker = vi.fn().mockImplementation(async (body: Record<string, unknown>) => {
            if (body.key === 'b') throw new Error('fallo b');
            return { success: true };
        });
        const notify = vi.fn();
        const { result } = makeHook(callWorker, notify);

        let ok = true;
        await act(async () => {
            ok = await result.current.config.saveConfigValues(
                [['a', '1'], ['b', '2']],
                'Guardado',
                'bloque',
                ['campoA', 'campoB'],
            );
        });

        expect(ok).toBe(false);
        expect(callWorker).toHaveBeenCalledWith({ action: 'save-config', key: 'a', value: '1' });
        expect(callWorker).toHaveBeenCalledWith({ action: 'save-config', key: 'b', value: '2' });
        expect(callWorker).toHaveBeenCalledWith({ action: 'save-config', key: 'a', value: '' });
        expect(result.current.config.cfg.a).toBe('');
        expect(result.current.config.savingBlock).toBeNull();
        expect(notify).toHaveBeenCalledWith('err', expect.stringContaining('Se revirtieron 1 cambio'));
    });

    it('saveConfigValues guarda, limpia marcas sucias y registra la auditoría en serie', async () => {
        const callWorker = vi.fn().mockResolvedValue({ success: true });
        const notify = vi.fn();
        sessionStorage.setItem('meteoalerta-admin-user', 'admin');
        const { result } = makeHook(callWorker, notify);

        act(() => { result.current.config.markDirty('dailyTime'); });
        await waitFor(() => expect(result.current.config.dirtyRef.current).toBe(true));

        let ok = false;
        await act(async () => {
            ok = await result.current.config.saveConfigValues([['daily_forecast_time', '08:30']], 'Hecho', 'daily', ['dailyTime']);
        });
        expect(ok).toBe(true);
        expect(result.current.config.cfg.daily_forecast_time).toBe('08:30');
        expect(result.current.config.dirtyFields.has('dailyTime')).toBe(false);
        expect(notify).toHaveBeenCalledWith('ok', 'Hecho');

        act(() => { result.current.config.logAudit('Acción de prueba'); });
        await waitFor(() => expect(result.current.config.auditRef.current?.[0]?.what).toBe('Acción de prueba'));
        await waitFor(() => expect(callWorker).toHaveBeenCalledWith(expect.objectContaining({ action: 'save-config', key: 'admin_audit_log' })));
        const auditCalls = callWorker.mock.calls.filter(c => c[0]?.key === 'admin_audit_log');
        const saved = auditCalls[auditCalls.length - 1]?.[0] as { value: string };
        const entries = JSON.parse(saved.value) as Array<{ who: string; what: string }>;
        expect(entries[0]).toMatchObject({ who: 'admin', what: 'Acción de prueba' });
        expect(entries[1]?.what).toContain('Configuración actualizada');
    });

    it('resetConfig vuelve al borrador inicial y limpia la auditoría', async () => {
        const callWorker = vi.fn().mockResolvedValue({ config: { daily_forecast_time: '08:00', admin_audit_log: '[]' } });
        const notify = vi.fn();
        const { result } = makeHook(callWorker, notify);

        await act(async () => { await result.current.config.loadConfig(true); });
        act(() => { result.current.config.resetConfig(); });

        expect(result.current.config.cfg).toEqual({});
        expect(result.current.config.cfgDraft.dailyTime).toBe('');
        expect(result.current.config.auditRef.current).toBeNull();
        expect(result.current.config.cfgError).toBeNull();
    });
});
