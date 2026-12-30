import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { WeatherAlert } from '../../types';
import { MapTab } from './MapTab';

const mocks = vi.hoisted(() => ({
    state: {} as Record<string, unknown>,
    mapAlerts: [] as WeatherAlert[],
}));

vi.mock('./NuevaContext', () => ({
    useNueva: () => mocks.state,
}));

vi.mock('../MapView', () => ({
    MapView: ({ alerts }: { alerts: WeatherAlert[] }) => {
        mocks.mapAlerts = alerts;
        return <div data-testid="map-view" />;
    },
}));

vi.mock('framer-motion', () => ({
    AnimatePresence: ({ children }: { children: ReactNode }) => <>{children}</>,
    motion: {
        div: ({ children }: { children: ReactNode }) => <div>{children}</div>,
        article: ({ children }: { children: ReactNode }) => <article>{children}</article>,
    },
}));

const makeAlert = (id: string, event: string): WeatherAlert => ({
    id,
    sent: '2026-12-30T10:00:00Z',
    event,
    severity: 'yellow',
    headline: '',
    description: '',
    instruction: '',
    area: 'Madrid',
    expires: '2026-12-30T20:00:00Z',
    language: 'es',
    raw: {} as WeatherAlert['raw'],
});

const baseState = () => ({
    user: null,
    darkMode: false,
    setCurrentTab: vi.fn(),
    setSelectedAlert: vi.fn(),
    videoReady: true,
    setVideoReady: vi.fn(),
    expandedCardId: null,
    setExpandedCardId: vi.fn(),
    alerts: [] as WeatherAlert[],
    alertsLoading: false,
    alertsError: false,
    refreshing: false,
    now: Date.now(),
    handleRefreshAlerts: vi.fn(),
    setZoneOnly: vi.fn(),
    zoneStatus: 'idle',
    filteredAlerts: [] as WeatherAlert[],
    hasZone: false,
    effectiveZoneOnly: false,
    visibleAlerts: [] as WeatherAlert[],
    alertRows: [],
});

describe('MapTab', () => {
    beforeEach(() => {
        mocks.mapAlerts = [];
        mocks.state = baseState();
    });

    it('pasa al mapa todas las alertas aunque los filtros oculten parte en la lista', async () => {
        const todas = [makeAlert('a1', 'Aviso de nieblas de nivel amarillo'), makeAlert('a2', 'Aviso de costeros de nivel naranja')];
        mocks.state = {
            ...baseState(),
            alerts: todas,
            filteredAlerts: [todas[0]],
            visibleAlerts: [todas[0]],
        };

        render(<MapTab />);

        expect(await screen.findByTestId('map-view')).toBeInTheDocument();
        expect(mocks.mapAlerts).toEqual(todas);
    });
});
