import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { LOADED_TTL, LOADED_TTL_POSTAL, useAdminLoaders } from './useAdminLoaders';

describe('useAdminLoaders', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it('marca una pestaña como cargada solo tras markLoaded y caduca con el TTL', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-01-01T10:00:00Z'));
        const { result } = renderHook(() => useAdminLoaders());

        expect(result.current.isFresh('panel')).toBe(false);
        act(() => { result.current.markLoaded('panel'); });
        expect(result.current.isFresh('panel')).toBe(true);

        act(() => { vi.advanceTimersByTime(LOADED_TTL + 1); });
        expect(result.current.isFresh('panel')).toBe(false);
    });

    it('la base de códigos postales usa un TTL mayor', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-01-01T10:00:00Z'));
        const { result } = renderHook(() => useAdminLoaders());

        act(() => { result.current.markLoaded('postal'); });
        act(() => { vi.advanceTimersByTime(LOADED_TTL + 1); });
        expect(result.current.isFresh('postal')).toBe(true);
        act(() => { vi.advanceTimersByTime(LOADED_TTL_POSTAL - LOADED_TTL + 1); });
        expect(result.current.isFresh('postal')).toBe(false);
    });

    it('bloquea cargas duplicadas mientras hay una en curso y las libera con endLoad', () => {
        const { result } = renderHook(() => useAdminLoaders());

        expect(result.current.beginLoad('usuarios')).toBe(true);
        expect(result.current.beginLoad('usuarios')).toBe(false);
        expect(result.current.inFlight.current.has('usuarios')).toBe(true);

        act(() => { result.current.endLoad('usuarios'); });
        expect(result.current.inFlight.current.has('usuarios')).toBe(false);
        expect(result.current.beginLoad('usuarios')).toBe(true);
    });

    it('clearLoads vacía las marcas de tiempo sin tocar las cargas en curso', () => {
        const { result } = renderHook(() => useAdminLoaders());

        act(() => {
            result.current.markLoaded('panel');
            result.current.beginLoad('panel');
            result.current.clearLoads();
        });
        expect(result.current.isFresh('panel')).toBe(false);
        expect(result.current.inFlight.current.has('panel')).toBe(true);
    });
});
