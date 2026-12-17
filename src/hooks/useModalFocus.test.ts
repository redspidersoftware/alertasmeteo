import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useModalFocus } from './useModalFocus';

/** Monta un panel focusable con dos botones y devuelve su ref. */
const setupPanel = () => {
    const panel = document.createElement('div');
    panel.tabIndex = -1;
    const btn1 = document.createElement('button');
    const btn2 = document.createElement('button');
    panel.append(btn1, btn2);
    document.body.appendChild(panel);
    const ref = { current: panel as HTMLElement | null };
    return { panel, btn1, btn2, ref };
};

describe('useModalFocus', () => {
    it('no hace nada con el modal cerrado', () => {
        const { ref } = setupPanel();
        const onClose = vi.fn();
        renderHook(() => useModalFocus(false, onClose, ref));
        expect(document.body.style.overflow).not.toBe('hidden');
        expect(onClose).not.toHaveBeenCalled();
    });

    it('bloquea el scroll del body mientras está abierto y lo restaura al cerrar', () => {
        const { ref } = setupPanel();
        const onClose = vi.fn();
        const { rerender, unmount } = renderHook(
            ({ open }) => useModalFocus(open, onClose, ref),
            { initialProps: { open: true } }
        );
        expect(document.body.style.overflow).toBe('hidden');

        rerender({ open: false });
        expect(document.body.style.overflow).not.toBe('hidden');

        rerender({ open: true });
        expect(document.body.style.overflow).toBe('hidden');
        unmount();
        expect(document.body.style.overflow).not.toBe('hidden');
    });

    it('cierra el modal con Escape', () => {
        const { ref } = setupPanel();
        const onClose = vi.fn();
        renderHook(() => useModalFocus(true, onClose, ref));
        expect(onClose).not.toHaveBeenCalled();

        act(() => {
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        });
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('enfoca el panel al abrir (siguiente frame)', async () => {
        const { panel, ref } = setupPanel();
        renderHook(() => useModalFocus(true, vi.fn(), ref));
        await act(async () => {
            await new Promise((r) => requestAnimationFrame(r));
        });
        expect(document.activeElement).toBe(panel);
    });

    it('devuelve el foco al elemento que abrió el modal al cerrar', () => {
        const trigger = document.createElement('button');
        document.body.appendChild(trigger);
        trigger.focus();

        const { ref } = setupPanel();
        const { unmount } = renderHook(() => useModalFocus(true, vi.fn(), ref));
        unmount();
        expect(document.activeElement).toBe(trigger);
        trigger.remove();
    });

    it('limpieza: el listener de Escape no sobrevive al desmontar', () => {
        const { ref } = setupPanel();
        const onClose = vi.fn();
        const { unmount } = renderHook(() => useModalFocus(true, onClose, ref));
        unmount();
        act(() => {
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        });
        expect(onClose).not.toHaveBeenCalled();
    });
});
