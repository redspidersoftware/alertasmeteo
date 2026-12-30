import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LanguageProvider } from '../context/LanguageProvider';
import type { WeatherAlert } from '../types';
import { AlertCard } from './AlertCard';

const future = '2099-12-31T20:00:00Z';
const makeAlert = (overrides: Partial<WeatherAlert> = {}): WeatherAlert => ({
    id: 'a1',
    sent: new Date().toISOString(),
    event: 'Lluvias intensas',
    severity: 'orange',
    headline: 'Aviso naranja por lluvias',
    description: 'Se esperan lluvias fuertes.',
    instruction: 'Evita desplazamientos.',
    area: 'Sierra de Madrid',
    expires: future,
    language: 'es',
    raw: { area: { areaDesc: 'Sierra de Madrid' } } as WeatherAlert['raw'],
    ...overrides,
});

const renderCard = (alert = makeAlert(), isTooltip = false) =>
    render(
        <LanguageProvider>
            <AlertCard alert={alert} isTooltip={isTooltip} />
        </LanguageProvider>,
    );

describe('AlertCard', () => {
    it('muestra los datos básicos y la gravedad', () => {
        renderCard();
        expect(screen.getByText('Aviso naranja por lluvias')).toBeInTheDocument();
        expect(screen.getByText('Sierra de Madrid')).toBeInTheDocument();
        expect(screen.getByText('Se esperan lluvias fuertes.')).toBeInTheDocument();
        expect(screen.getByText('Ver más detalles')).toBeInTheDocument();
    });

    it('se expande al pulsar y se colapsa con «Ver menos»', async () => {
        renderCard();
        fireEvent.click(screen.getByText('Aviso naranja por lluvias'));

        expect(screen.getByText('Evita desplazamientos.')).toBeInTheDocument();
        expect(screen.getAllByText('Se esperan lluvias fuertes.').length).toBeGreaterThanOrEqual(1);

        fireEvent.click(screen.getByText('Ver menos'));
        await waitFor(() => {
            expect(screen.queryByText('Evita desplazamientos.')).not.toBeInTheDocument();
        });
    });

    it('en modo tooltip no se expande ni muestra el enlace de detalles', () => {
        renderCard(makeAlert(), true);
        expect(screen.queryByText('Ver más detalles')).not.toBeInTheDocument();
        expect(screen.queryByText('Ver menos')).not.toBeInTheDocument();
    });

    it('no falla sin instrucciones ni descripción', () => {
        renderCard(makeAlert({ instruction: '', description: '', headline: '' }));
        expect(screen.getByText('Sierra de Madrid')).toBeInTheDocument();
    });
});
