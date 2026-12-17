import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ErrorBoundary } from './ErrorBoundary';

const Bomb = ({ message = 'boom' }: { message?: string }) => {
    throw new Error(message);
};

describe('ErrorBoundary', () => {
    it('renderiza a sus hijos cuando no hay error', () => {
        render(
            <ErrorBoundary>
                <p>contenido sano</p>
            </ErrorBoundary>
        );
        expect(screen.getByText('contenido sano')).toBeInTheDocument();
    });

    it('muestra la pantalla de error cuando un hijo lanza', () => {
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        render(
            <ErrorBoundary>
                <Bomb message="fallo grave" />
            </ErrorBoundary>
        );
        expect(screen.getByText('Algo salió mal')).toBeInTheDocument();
        expect(screen.getByText(/fallo grave/)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Recargar Página' })).toBeInTheDocument();
        spy.mockRestore();
    });

    it('oculta el contenido original tras el error', () => {
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        render(
            <ErrorBoundary>
                <>
                    <p>contenido sano</p>
                    <Bomb />
                </>
            </ErrorBoundary>
        );
        expect(screen.queryByText('contenido sano')).not.toBeInTheDocument();
        spy.mockRestore();
    });
});
