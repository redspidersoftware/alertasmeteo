import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { CiStatus } from './CiStatus';

const RUN = (over: Partial<Record<string, unknown>> = {}) => ({
    id: 101,
    name: 'CI',
    display_title: 'feat: cambios',
    head_branch: 'main',
    status: 'completed',
    conclusion: 'success',
    html_url: 'https://github.com/x/y/actions/runs/101',
    updated_at: new Date().toISOString(),
    run_number: 42,
    ...over,
});

const okJson = (body: unknown) => Promise.resolve({
    ok: true,
    status: 200,
    json: () => Promise.resolve(body),
});

describe('CiStatus', () => {
    beforeEach(() => {
        sessionStorage.clear();
        vi.restoreAllMocks();
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('muestra el resultado del último run y sus pasos', async () => {
        vi.stubGlobal('fetch', vi.fn((url: string) => {
            if (url.includes('/jobs')) {
                return okJson({
                    jobs: [{
                        name: 'ci', status: 'completed', conclusion: 'success',
                        steps: [
                            { name: 'Set up job', status: 'completed', conclusion: 'success' },
                            { name: 'Run npm run lint', status: 'completed', conclusion: 'success' },
                            { name: 'Run npm test', status: 'completed', conclusion: 'success' },
                            { name: 'Run npm run build', status: 'completed', conclusion: 'success' },
                        ],
                    }],
                });
            }
            return okJson({ workflow_runs: [RUN(), RUN({ id: 100, run_number: 41, conclusion: 'failure', html_url: 'https://github.com/x/y/actions/runs/100' })] });
        }));

        render(<CiStatus />);

        // "En verde" aparece en la cabecera y en cada paso: comprobamos que existe
        expect((await screen.findAllByText('En verde')).length).toBeGreaterThan(0);
        expect(screen.getByText('#42')).toBeInTheDocument();
        expect(screen.getByText('feat: cambios')).toBeInTheDocument();
        expect(screen.getByText('Ver ejecución')).toHaveAttribute('href', 'https://github.com/x/y/actions/runs/101');

        // pasos visibles y sin los de plantilla de GitHub
        expect(await screen.findByText('Run npm test')).toBeInTheDocument();
        expect(screen.getByText('Run npm run lint')).toBeInTheDocument();
        expect(screen.queryByText('Set up job')).not.toBeInTheDocument();

        // historial: run #41 (fallo) con su enlace — el historial solo pinta icono
        expect(screen.getByText('CI #41')).toBeInTheDocument();
        expect(screen.getByText('CI #41').closest('li')?.querySelector('a'))
            .toHaveAttribute('href', 'https://github.com/x/y/actions/runs/100');
    });

    it('cachea la respuesta en sessionStorage y no vuelve a llamar', async () => {
        const fetchMock = vi.fn(() => okJson({ workflow_runs: [RUN()] }));
        vi.stubGlobal('fetch', fetchMock);

        const { unmount } = render(<CiStatus />);
        await waitFor(() => expect(screen.getAllByText('En verde').length).toBeGreaterThan(0));
        // cada consulta son 2 peticiones: runs + jobs
        expect(fetchMock).toHaveBeenCalledTimes(2);
        unmount();

        render(<CiStatus />);
        await waitFor(() => expect(screen.getAllByText('En verde').length).toBeGreaterThan(0));
        // segunda montada: sirve de caché, sin nuevas peticiones
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('muestra mensaje de límite de peticiones con error 403', async () => {
        vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({
            ok: false,
            status: 403,
            json: () => Promise.resolve({}),
        })));

        render(<CiStatus />);
        expect(await screen.findByText('Sin estado del CI')).toBeInTheDocument();
        expect(screen.getByText(/60\/h sin token/)).toBeInTheDocument();
    });

    it('muestra el estado vacío cuando no hay ejecuciones', async () => {
        vi.stubGlobal('fetch', vi.fn(() => okJson({ workflow_runs: [] })));

        render(<CiStatus />);
        expect(await screen.findByText('Sin ejecuciones')).toBeInTheDocument();
    });
});
