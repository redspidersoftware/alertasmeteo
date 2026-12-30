import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LanguageProvider } from '../context/LanguageProvider';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('../lib/supabase', () => ({
    supabase: { functions: { invoke } },
}));

import { UnsubscribePage } from './UnsubscribePage';

const renderPage = () =>
    render(
        <MemoryRouter>
            <LanguageProvider>
                <UnsubscribePage />
            </LanguageProvider>
        </MemoryRouter>,
    );

const passwordInput = () =>
    document.querySelector('input[type="password"], input[type="text"][name="password"]') as HTMLInputElement
    ?? (Array.from(document.querySelectorAll('input')).find(i => i.placeholder.includes('•')) as HTMLInputElement);

describe('UnsubscribePage', () => {
    beforeEach(() => {
        invoke.mockReset();
        vi.spyOn(console, 'error').mockImplementation(() => {});
        window.history.pushState({}, '', '/unsubscribe');
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('envía la baja con email y contraseña y muestra el éxito', async () => {
        invoke.mockResolvedValue({ data: { success: true }, error: null });
        renderPage();

        fireEvent.change(screen.getByPlaceholderText('tu@email.com'), {
            target: { value: 'user@example.com' },
        });
        fireEvent.change(passwordInput(), {
            target: { value: 'secreto123' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Eliminar mi cuenta' }));

        await waitFor(() => {
            expect(invoke).toHaveBeenCalledWith('delete-user', {
                body: { email: 'user@example.com', password: 'secreto123' },
            });
        });
        expect(await screen.findByText('Cuenta eliminada')).toBeInTheDocument();
    });

    it('muestra el error si la Edge Function rechaza la baja', async () => {
        invoke.mockResolvedValue({ data: { success: false, error: 'credential' }, error: null });
        renderPage();

        fireEvent.change(screen.getByPlaceholderText('tu@email.com'), {
            target: { value: 'user@example.com' },
        });
        fireEvent.change(passwordInput(), {
            target: { value: 'mal' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Eliminar mi cuenta' }));

        expect(await screen.findByText('No se pudo eliminar la cuenta. Verifica tus datos.')).toBeInTheDocument();
        expect(console.error).toHaveBeenCalled();
    });

    it('muestra error de red sin romper la página', async () => {
        invoke.mockRejectedValue(new Error('offline'));
        renderPage();

        fireEvent.change(screen.getByPlaceholderText('tu@email.com'), {
            target: { value: 'user@example.com' },
        });
        fireEvent.change(passwordInput(), {
            target: { value: 'x' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Eliminar mi cuenta' }));

        expect(await screen.findByText('No se pudo eliminar la cuenta. Verifica tus datos.')).toBeInTheDocument();
    });

    it('permite alternar la visibilidad de la contraseña', () => {
        renderPage();
        const input = passwordInput();
        expect(input).toHaveAttribute('type', 'password');
        fireEvent.click(screen.getByText('visibility').closest('button')!);
        expect(input).toHaveAttribute('type', 'text');
        fireEvent.click(screen.getByText('visibility_off').closest('button')!);
        expect(input).toHaveAttribute('type', 'password');
    });

    it('procesa la baja directa desde el enlace del correo', async () => {
        invoke.mockResolvedValue({ data: { success: true }, error: null });
        window.history.pushState({}, '', '/unsubscribe?email=user%40example.com&token=tok123');
        renderPage();

        expect(await screen.findByText('user@example.com')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /Eliminar mi cuenta definitivamente/ }));

        await waitFor(() => {
            expect(invoke).toHaveBeenCalledWith('direct-unsubscribe', {
                body: { email: 'user@example.com', token: 'tok123' },
            });
        });
        expect(await screen.findByText('Cuenta eliminada')).toBeInTheDocument();
    });

    it('muestra el error del enlace directo caducado', async () => {
        invoke.mockResolvedValue({ data: { success: false, error: 'Enlace caducado' }, error: null });
        window.history.pushState({}, '', '/unsubscribe?email=user%40example.com&token=old');
        renderPage();

        fireEvent.click(await screen.findByRole('button', { name: /Eliminar mi cuenta definitivamente/ }));

        expect(await screen.findByText('Enlace caducado')).toBeInTheDocument();
    });
});
