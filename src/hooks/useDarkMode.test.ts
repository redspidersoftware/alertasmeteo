import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useDarkMode } from './useDarkMode';

const STORAGE_KEY = 'meteoalerta-dark-mode';

const mockMatchMedia = (matches: boolean) => {
    vi.stubGlobal('matchMedia', vi.fn().mockImplementation((query: string) => ({
        matches,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
    })));
};

describe('useDarkMode', () => {
    beforeEach(() => {
        localStorage.clear();
        document.documentElement.classList.remove('dark');
        document.querySelector('meta[name="theme-color"]')?.remove();
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('usa la preferencia del sistema cuando no hay valor guardado', () => {
        mockMatchMedia(true);
        const { result } = renderHook(() => useDarkMode());
        expect(result.current.dark).toBe(true);

        // el efecto persistió el valor: lo limpiamos para probar la rama del sistema
        localStorage.clear();
        mockMatchMedia(false);
        const { result: result2 } = renderHook(() => useDarkMode());
        expect(result2.current.dark).toBe(false);
    });

    it('prioriza el valor guardado en localStorage sobre el sistema', () => {
        localStorage.setItem(STORAGE_KEY, 'true');
        mockMatchMedia(false);
        const { result } = renderHook(() => useDarkMode());
        expect(result.current.dark).toBe(true);

        localStorage.setItem(STORAGE_KEY, 'false');
        mockMatchMedia(true);
        const { result: result2 } = renderHook(() => useDarkMode());
        expect(result2.current.dark).toBe(false);
    });

    it('alterna el modo, aplica la clase dark y persiste el valor', () => {
        mockMatchMedia(false);
        const { result } = renderHook(() => useDarkMode());
        expect(result.current.dark).toBe(false);
        expect(document.documentElement.classList.contains('dark')).toBe(false);

        act(() => result.current.toggle());
        expect(result.current.dark).toBe(true);
        expect(document.documentElement.classList.contains('dark')).toBe(true);
        expect(localStorage.getItem(STORAGE_KEY)).toBe('true');

        act(() => result.current.toggle());
        expect(result.current.dark).toBe(false);
        expect(document.documentElement.classList.contains('dark')).toBe(false);
        expect(localStorage.getItem(STORAGE_KEY)).toBe('false');
    });

    it('actualiza el meta theme-color según el modo', () => {
        const meta = document.createElement('meta');
        meta.setAttribute('name', 'theme-color');
        document.head.appendChild(meta);

        mockMatchMedia(false);
        const { result } = renderHook(() => useDarkMode());
        act(() => result.current.toggle());

        expect(meta.getAttribute('content')).toBe('#0f172a');
        act(() => result.current.toggle());
        expect(meta.getAttribute('content')).toBe('#003f87');

        meta.remove();
    });
});
