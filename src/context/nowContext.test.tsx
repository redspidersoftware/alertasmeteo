import { createElement } from 'react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { NowContext } from './nowContext';
import { useSharedNow } from '../hooks/useAlertDynamics';

describe('useSharedNow', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it('usa el reloj de NowContext sin abrir su propio intervalo', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-11-01T12:00:00Z'));
        const setIntervalSpy = vi.spyOn(globalThis, 'setInterval');
        const sharedNow = Date.parse('2026-11-01T11:59:00Z');

        const wrapper = ({ children }: { children: ReactNode }) =>
            createElement(NowContext.Provider, { value: sharedNow }, children);

        const { result } = renderHook(() => useSharedNow(), { wrapper });
        expect(result.current).toBe(sharedNow);
        expect(setIntervalSpy).not.toHaveBeenCalled();
        setIntervalSpy.mockRestore();
    });

    it('crea su propio intervalo cuando no hay proveedor', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-11-01T12:00:00Z'));

        const { result } = renderHook(() => useSharedNow(1000));
        expect(result.current).toBe(Date.parse('2026-11-01T12:00:00Z'));

        act(() => {
            vi.advanceTimersByTime(1000);
        });
        expect(result.current).toBe(Date.parse('2026-11-01T12:00:01Z'));
    });
});
