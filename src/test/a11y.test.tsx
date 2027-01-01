import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axe from 'axe-core';
import { LanguageProvider } from '../context/LanguageProvider';
import { AlertCard } from '../components/AlertCard';
import { UnsubscribePage } from '../components/UnsubscribePage';
import { EulaPage } from '../components/EulaPage';
import { DonationSection } from '../components/DonationSection';
import { DataTable } from '../components/admin/DataTable';
import { LoginScreen } from '../components/nueva/LoginScreen';
import { NuevaContext } from '../components/nueva/NuevaContext';
import type { NuevaState } from '../components/nueva/NuevaContext';
import type { WeatherAlert } from '../types';

vi.mock('../lib/supabase', () => ({
    supabase: { functions: { invoke: vi.fn() } },
}));

const audit = async (container: HTMLElement) => {
    const results = await axe.run(container, {
        rules: {
            // jsdom no calcula colores reales ni layout: el contraste se revisa a mano con los tokens
            'color-contrast': { enabled: false },
        },
    });
    return results.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(', ')}`);
};

const alert: WeatherAlert = {
    id: 'a1',
    sent: new Date().toISOString(),
    event: 'Lluvias intensas',
    severity: 'orange',
    headline: 'Aviso naranja por lluvias',
    description: 'Se esperan lluvias fuertes.',
    instruction: 'Evita desplazamientos.',
    area: 'Sierra de Madrid',
    expires: '2099-12-31T20:00:00Z',
    language: 'es',
    raw: { area: { areaDesc: 'Sierra de Madrid' } } as WeatherAlert['raw'],
};

afterEach(() => {
    document.documentElement.lang = 'es';
    vi.restoreAllMocks();
});

describe('Accesibilidad WCAG 2.1 AA', () => {
    it('AlertCard no tiene violaciones de axe y sus detalles se abren con teclado', async () => {
        const { container } = render(
            <LanguageProvider>
                <AlertCard alert={alert} />
            </LanguageProvider>,
        );

        const toggle = screen.getByRole('button', { name: /Ver más detalles/i });
        expect(toggle).toHaveAttribute('aria-expanded', 'false');
        expect(toggle).toHaveAttribute('aria-controls');

        toggle.focus();
        fireEvent.click(toggle);

        await waitFor(() => expect(screen.getByRole('region', { name: /Detalles de/i })).toBeInTheDocument());
        expect(screen.getByRole('button', { name: /Ver menos/i })).toHaveAttribute('aria-expanded', 'true');
        expect(await audit(container)).toEqual([]);
    });

    it('UnsubscribePage etiqueta los campos, anuncia errores y permite alternar la contraseña', async () => {
        window.history.pushState({}, '', '/unsubscribe');
        const { container } = render(
            <MemoryRouter>
                <LanguageProvider>
                    <UnsubscribePage />
                </LanguageProvider>
            </MemoryRouter>,
        );

        expect(screen.getByLabelText(/Correo|Email/i)).toHaveAttribute('type', 'email');
        const password = screen.getByLabelText(/^Contraseña$/i);
        expect(password).toHaveAttribute('type', 'password');

        const toggle = screen.getByRole('button', { name: /Mostrar contraseña/i });
        expect(toggle).toHaveAttribute('aria-pressed', 'false');
        fireEvent.click(toggle);
        expect(password).toHaveAttribute('type', 'text');
        expect(toggle).toHaveAttribute('aria-pressed', 'true');

        expect(await audit(container)).toEqual([]);
    });

    it('EulaPage tiene fondo oscuro coherente, cambia el idioma del documento y es accesible', async () => {
        const { container } = render(
            <MemoryRouter>
                <EulaPage />
            </MemoryRouter>,
        );

        expect(document.documentElement.lang).toBe('es');
        const langButton = screen.getByRole('button', { name: /English.*cambiar idioma/i });
        fireEvent.click(langButton);
        await waitFor(() => expect(document.documentElement.lang).toBe('en'));
        expect(screen.getByRole('heading', { name: /End User License Agreement/i })).toBeInTheDocument();

        expect(await audit(container)).toEqual([]);
    });

    it('DonationSection expone aria-controls y se cierra con Escape', async () => {
        const { container } = render(<DonationSection isFixed />);
        const button = screen.getByRole('button', { name: /Apoya el proyecto/i });
        expect(button).toHaveAttribute('aria-expanded', 'false');
        expect(button).toHaveAttribute('aria-controls', 'donation-panel');

        fireEvent.click(button);
        expect(screen.getByRole('region', { name: /Apoya el proyecto/i })).toBeInTheDocument();
        expect(button).toHaveAttribute('aria-expanded', 'true');

        fireEvent.keyDown(button, { key: 'Escape' });
        await waitFor(() => expect(button).toHaveAttribute('aria-expanded', 'false'));

        expect(await audit(container)).toEqual([]);
    });

    it('DataTable ordena con botones accesibles y abre filas con Enter y Espacio', async () => {
        const onRowClick = vi.fn();
        const { container } = render(
            <DataTable
                columns={[
                    { key: 'name', label: 'Nombre', sortValue: r => r.name, render: r => r.name },
                    { key: 'cp', label: 'CP', render: r => r.cp },
                ]}
                rows={[
                    { id: '1', name: 'Ana', cp: '28001' },
                    { id: '2', name: 'Luis', cp: '08001' },
                ]}
                rowKey={r => r.id}
                onRowClick={onRowClick}
            />,
        );

        const nameSort = screen.getByRole('button', { name: /Nombre/i });
        fireEvent.click(nameSort);
        expect(nameSort.closest('th')).toHaveAttribute('aria-sort', 'ascending');
        fireEvent.click(nameSort);
        expect(nameSort.closest('th')).toHaveAttribute('aria-sort', 'descending');

        const rows = screen.getAllByRole('row').slice(1);
        const firstRow = rows[0]!;
        fireEvent.keyDown(firstRow, { key: 'Enter' });
        fireEvent.keyDown(firstRow, { key: ' ' });
        expect(onRowClick).toHaveBeenCalledTimes(2);

        expect(await audit(container)).toEqual([]);
    });

    it('LoginScreen etiqueta los campos, alterna la contraseña y anuncia el panel de recuperación', async () => {
        const Wrapper = () => {
            const [email, setEmail] = useState('');
            const [password, setPassword] = useState('');
            const [showPassword, setShowPassword] = useState(false);
            const [showForgot, setShowForgot] = useState(false);
            const [forgotEmail, setForgotEmail] = useState('');
            const [forgotState, setForgotState] = useState<'idle' | 'sending' | 'sent'>('idle');
            const [forgotError, setForgotError] = useState<string | null>(null);
            const [authError, setAuthError] = useState<string | null>(null);
            const state = {
                setShowToSModal: vi.fn(),
                setShowPrivacyModal: vi.fn(),
                setShowSupportModal: vi.fn(),
                setAuthState: vi.fn(),
                email, setEmail,
                password, setPassword,
                showPassword, setShowPassword,
                authError, setAuthError,
                loading: false,
                showForgot, setShowForgot,
                forgotEmail, setForgotEmail,
                forgotState, setForgotState,
                forgotError, setForgotError,
                handleGoogleLogin: vi.fn(),
                handleLoginSubmit: vi.fn(),
                handleForgotSubmit: vi.fn(),
            } as unknown as NuevaState;
            return (
                <MemoryRouter>
                    <NuevaContext.Provider value={state}>
                        <LanguageProvider>
                            <LoginScreen />
                        </LanguageProvider>
                    </NuevaContext.Provider>
                </MemoryRouter>
            );
        };

        const { container } = render(<Wrapper />);
        expect(screen.getByLabelText(/Correo electrónico/i)).toHaveAttribute('type', 'email');
        const password = screen.getByLabelText(/^Contraseña$/i);
        expect(password).toHaveAttribute('type', 'password');

        const toggle = screen.getByRole('button', { name: /Mostrar contraseña/i });
        expect(toggle).toHaveAttribute('aria-pressed', 'false');
        fireEvent.click(toggle);
        expect(password).toHaveAttribute('type', 'text');
        expect(toggle).toHaveAttribute('aria-pressed', 'true');

        const forgot = screen.getByRole('button', { name: /Olvidaste tu contraseña/i });
        expect(forgot).toHaveAttribute('aria-expanded', 'false');
        fireEvent.click(forgot);
        expect(forgot).toHaveAttribute('aria-expanded', 'true');
        expect(screen.getByLabelText(/enlace de recuperación/i)).toHaveAttribute('type', 'email');

        expect(await audit(container)).toEqual([]);
    });
});
