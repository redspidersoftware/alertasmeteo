import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { AlertCardSkeleton, AppShellSkeleton, MapSkeleton, Skeleton } from './Skeleton';

describe('Skeleton', () => {
    it('aplica la clase skeleton y queda oculto para lectores', () => {
        const { container } = render(<Skeleton className="h-4 w-24" />);
        const el = container.firstChild as HTMLElement;
        expect(el.classList.contains('skeleton')).toBe(true);
        expect(el.classList.contains('h-4')).toBe(true);
        expect(el.classList.contains('w-24')).toBe(true);
        expect(el.getAttribute('aria-hidden')).toBe('true');
    });

    it('funciona sin className', () => {
        const { container } = render(<Skeleton />);
        expect((container.firstChild as HTMLElement).classList.contains('skeleton')).toBe(true);
    });
});

describe('AlertCardSkeleton', () => {
    it('renderiza bloques ocultos para lectores', () => {
        const { container } = render(<AlertCardSkeleton />);
        expect(container.querySelector('[aria-hidden="true"]')).not.toBeNull();
        // barra de severidad + varias líneas
        expect(container.querySelectorAll('.skeleton').length).toBeGreaterThan(3);
    });
});

describe('AppShellSkeleton', () => {
    it('renderiza sidebar, cabecera y área de contenido', () => {
        const { container } = render(<AppShellSkeleton />);
        expect(container.querySelector('aside')).not.toBeNull();
        expect(container.querySelectorAll('.skeleton').length).toBeGreaterThan(5);
        expect(container.firstChild).toHaveAttribute('aria-hidden', 'true');
    });
});

describe('MapSkeleton', () => {
    it('renderiza el placeholder del mapa', () => {
        const { container } = render(<MapSkeleton />);
        expect(container.querySelector('.skeleton')).not.toBeNull();
        expect(container.firstChild).toHaveAttribute('aria-hidden', 'true');
    });
});
