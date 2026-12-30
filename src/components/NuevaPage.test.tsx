import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
    state: {} as Record<string, unknown>,
}));

vi.mock('framer-motion', () => ({
    AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('./nueva/useNuevaState', () => ({ useNuevaState: () => mocks.state }));
vi.mock('./AppHeader', () => ({ AppHeader: () => <div data-testid="app-header" /> }));
vi.mock('./nueva/AuthRecovery', () => ({
    RecoveryScreen: () => <div data-testid="recovery" />,
    AuthLoadingScreen: () => <div data-testid="auth-loading" />,
}));
vi.mock('./nueva/LoginScreen', () => ({ LoginScreen: () => <div data-testid="login" /> }));
vi.mock('./nueva/RegisterScreen', () => ({ RegisterScreen: () => <div data-testid="register" /> }));
vi.mock('./nueva/Sidebar', () => ({ Sidebar: () => <div data-testid="sidebar" /> }));
vi.mock('./nueva/BottomNav', () => ({ BottomNav: () => <div data-testid="bottom-nav" /> }));
vi.mock('./nueva/MapTab', () => ({ MapTab: () => <div data-testid="map-tab" /> }));
vi.mock('./nueva/InfoTab', () => ({ InfoTab: () => <div data-testid="info-tab" /> }));
vi.mock('./nueva/AlertsTab', () => ({ AlertsTab: () => <div data-testid="alerts-tab" /> }));
vi.mock('./nueva/SettingsTab', () => ({ SettingsTab: () => <div data-testid="settings-tab" /> }));
vi.mock('./nueva/LegalModals', () => ({ LegalModals: () => null }));
vi.mock('./nueva/SupportModal', () => ({ SupportModal: () => null }));

import { NuevaPage } from './NuevaPage';

const baseState = () => ({
    user: null,
    recoveryMode: false,
    initializing: false,
    online: true,
    darkMode: false,
    toggleDarkMode: vi.fn(),
    currentTab: 'map',
    selectedAlert: null,
    alertsLoading: false,
    refreshing: false,
    lastUpdatedAt: null,
    now: Date.now(),
    handleRefreshAlerts: vi.fn(),
    filteredAlerts: [],
    topSeverity: null,
    authState: 'login',
});

describe('NuevaPage (flujos de sesión y pestañas)', () => {
    beforeEach(() => {
        mocks.state = baseState();
    });

    it('muestra la pantalla de login cuando no hay sesión', () => {
        render(<NuevaPage />);
        expect(screen.getByTestId('login')).toBeInTheDocument();
        expect(screen.queryByTestId('register')).not.toBeInTheDocument();
    });

    it('muestra el registro cuando el estado de auth es register', () => {
        mocks.state = { ...baseState(), authState: 'register' };
        render(<NuevaPage />);
        expect(screen.getByTestId('register')).toBeInTheDocument();
        expect(screen.queryByTestId('login')).not.toBeInTheDocument();
    });

    it('muestra la recuperación de contraseña', () => {
        mocks.state = { ...baseState(), recoveryMode: true };
        render(<NuevaPage />);
        expect(screen.getByTestId('recovery')).toBeInTheDocument();
    });

    it('muestra la carga inicial mientras se restaura la sesión', () => {
        mocks.state = { ...baseState(), initializing: true };
        render(<NuevaPage />);
        expect(screen.getByTestId('auth-loading')).toBeInTheDocument();
        expect(screen.queryByTestId('login')).not.toBeInTheDocument();
    });

    it('muestra la pestaña activa cuando hay sesión', () => {
        const logged = { ...baseState(), user: { id: 'u1' } };

        mocks.state = { ...logged, currentTab: 'map' };
        const { rerender } = render(<NuevaPage />);
        expect(screen.getByTestId('map-tab')).toBeInTheDocument();
        expect(screen.getByTestId('app-header')).toBeInTheDocument();
        expect(screen.getByTestId('sidebar')).toBeInTheDocument();
        expect(screen.getByTestId('bottom-nav')).toBeInTheDocument();

        for (const [tab, testId] of [
            ['info', 'info-tab'],
            ['alertas', 'alerts-tab'],
            ['settings', 'settings-tab'],
        ] as const) {
            mocks.state = { ...logged, currentTab: tab };
            rerender(<NuevaPage />);
            expect(screen.getByTestId(testId)).toBeInTheDocument();
        }
    });

    it('avisa cuando no hay conexión', () => {
        mocks.state = { ...baseState(), online: false };
        render(<NuevaPage />);
        expect(screen.getByRole('status')).toHaveTextContent('Sin conexión a internet');
    });

    it('no muestra el aviso de conexión cuando online es true', () => {
        render(<NuevaPage />);
        expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });
});
