import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { EmptyState } from './EmptyState';

describe('EmptyState', () => {
    it('muestra icono, título y descripción', () => {
        render(
            <EmptyState
                icon="inbox"
                title="Sin alertas"
                description="No hay alertas activas en tu zona."
            />
        );
        expect(screen.getByText('inbox')).toBeInTheDocument();
        expect(screen.getByText('Sin alertas')).toBeInTheDocument();
        expect(screen.getByText('No hay alertas activas en tu zona.')).toBeInTheDocument();
    });

    it('no renderiza botones si no hay acciones', () => {
        render(<EmptyState icon="inbox" title="Título" description="Descripción" />);
        expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });

    it('ejecuta la acción primaria al hacer clic', () => {
        const onClick = vi.fn();
        render(
            <EmptyState
                icon="inbox"
                title="Título"
                description="Descripción"
                primaryAction={{ label: 'Ver todo', onClick }}
            />
        );
        const btn = screen.getByRole('button', { name: 'Ver todo' });
        expect(onClick).not.toHaveBeenCalled();
        btn.click();
        expect(onClick).toHaveBeenCalledTimes(1);
    });

    it('renderiza ambas acciones cuando se definen', () => {
        const primary = vi.fn();
        const secondary = vi.fn();
        render(
            <EmptyState
                icon="inbox"
                title="Título"
                description="Descripción"
                primaryAction={{ label: 'Primaria', onClick: primary }}
                secondaryAction={{ label: 'Secundaria', onClick: secondary }}
            />
        );
        screen.getByRole('button', { name: 'Primaria' }).click();
        screen.getByRole('button', { name: 'Secundaria' }).click();
        expect(primary).toHaveBeenCalledTimes(1);
        expect(secondary).toHaveBeenCalledTimes(1);
    });
});
