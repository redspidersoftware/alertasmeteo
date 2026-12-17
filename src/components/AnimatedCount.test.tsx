import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { AnimatedCount } from './AnimatedCount';

/** Mock de matchMedia para controlar prefers-reduced-motion. */
const mockReducedMotion = (matches: boolean) => {
    vi.stubGlobal('matchMedia', vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('prefers-reduced-motion') ? matches : false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
    })));
};

describe('AnimatedCount', () => {
    beforeEach(() => {
        mockReducedMotion(false);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    it('muestra el valor inicial sin animar', () => {
        render(<AnimatedCount value={42} />);
        expect(screen.getByText('42')).toBeInTheDocument();
    });

    it('usa tabular-nums y respeta la clase personalizada', () => {
        const { container } = render(<AnimatedCount value={7} className="text-lg" />);
        const span = container.querySelector('span')!;
        expect(span.className).toContain('tabular-nums');
        expect(span.className).toContain('text-lg');
    });

    it('salta directamente al valor con prefers-reduced-motion', async () => {
        mockReducedMotion(true);
        const { rerender } = render(<AnimatedCount value={10} />);
        rerender(<AnimatedCount value={99} />);
        // la rama reduce se ejecuta dentro de requestAnimationFrame: esperamos un frame
        await act(async () => {
            await new Promise((r) => requestAnimationFrame(r));
        });
        expect(screen.getByText('99')).toBeInTheDocument();
    });

    it('llega al valor final cuando termina la animación', () => {
        vi.useFakeTimers();
        const { rerender } = render(<AnimatedCount value={0} />);
        rerender(<AnimatedCount value={100} />);

        // rAF con fake timers: avanzamos los frames de la animación (350 ms)
        act(() => {
            for (let i = 0; i < 30; i++) vi.advanceTimersByTime(16);
        });
        expect(screen.getByText('100')).toBeInTheDocument();
    });

    it('no re-anima si el valor no cambia', () => {
        const { rerender } = render(<AnimatedCount value={5} />);
        rerender(<AnimatedCount value={5} />);
        expect(screen.getByText('5')).toBeInTheDocument();
    });
});
