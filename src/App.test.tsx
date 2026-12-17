import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

// Componentes pesados (supabase, leaflet, framer) → sustituidos por marcadores
vi.mock('./components/NuevaPage', () => ({ NuevaPage: () => <div data-testid="home" /> }));
vi.mock('./components/DonationSection', () => ({ DonationSection: () => null }));
vi.mock('./components/EulaPage', () => ({ EulaPage: () => <div data-testid="eula" /> }));
vi.mock('./components/UnsubscribePage', () => ({ UnsubscribePage: () => <div data-testid="unsubscribe" /> }));
vi.mock('./components/AdminPage', () => ({ AdminPage: () => <div data-testid="admin" /> }));
// AuthProvider real llama a supabase.auth: lo sustituimos (no aporta al test de rutas)
vi.mock('./context/AuthContext', () => ({
    AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import App from './App';

const goTo = (path: string) => window.history.pushState({}, '', path);

describe('App (enrutado)', () => {
    beforeEach(() => {
        window.scrollTo = vi.fn();
        goTo('/');
    });

    it('renderiza la home en /', async () => {
        render(<App />);
        expect(await screen.findByTestId('home')).toBeInTheDocument();
    });

    it('renderiza la EULA en /eula', async () => {
        goTo('/eula');
        render(<App />);
        expect(await screen.findByTestId('eula')).toBeInTheDocument();
        expect(screen.queryByTestId('home')).not.toBeInTheDocument();
    });

    it('renderiza la baja en /unsubscribe', async () => {
        goTo('/unsubscribe');
        render(<App />);
        expect(await screen.findByTestId('unsubscribe')).toBeInTheDocument();
        expect(screen.queryByTestId('home')).not.toBeInTheDocument();
    });

    it('renderiza el panel admin en /admin', async () => {
        goTo('/admin');
        render(<App />);
        expect(await screen.findByTestId('admin')).toBeInTheDocument();
        expect(screen.queryByTestId('home')).not.toBeInTheDocument();
    });

    it('acepta /nueva (deep-link del OAuth de Google)', async () => {
        goTo('/nueva');
        render(<App />);
        expect(await screen.findByTestId('home')).toBeInTheDocument();
    });

    it('redirige cualquier URL desconocida a / (404 → home)', async () => {
        goTo('/ruta-que-no-existe');
        render(<App />);
        expect(await screen.findByTestId('home')).toBeInTheDocument();
        expect(window.location.pathname).toBe('/');
    });

    it('mantiene los query params al entrar en / (deep-link de push)', async () => {
        goTo('/?alert=abc123&tab=alertas');
        render(<App />);
        expect(await screen.findByTestId('home')).toBeInTheDocument();
        expect(window.location.search).toBe('?alert=abc123&tab=alertas');
    });
});
