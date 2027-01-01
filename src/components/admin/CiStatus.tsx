import { useCallback, useEffect, useState } from 'react';
import { BTN, Card, Empty, Loading } from './AdminUi';
import { rel } from './helpers';

/**
 * Estado de GitHub Actions (lint + test + build) en la pestaña Tests.
 *
 * Usa la API pública de GitHub (el repo es público, sin token): 60 peticiones
 * por hora e IP, así que se cachea en sessionStorage 5 minutos y hay botón de
 * actualizar. No ejecuta nada: solo lee el último resultado del CI.
 */

const REPO = import.meta.env.VITE_GITHUB_REPO || 'redspidersoftware/alertasmeteo';
const API = `https://api.github.com/repos/${REPO}/actions/runs`;
/** Clave de sessionStorage del caché de estado del CI (la limpia el logout del panel). */
export const CI_CACHE_KEY = 'meteoalerta-ci-status';
const CACHE_TTL = 5 * 60 * 1000;

interface CiRun {
    id: number;
    name: string;
    display_title: string;
    head_branch: string;
    status: string;
    conclusion: string | null;
    html_url: string;
    updated_at: string;
    run_number: number;
}

interface CiStep {
    name: string;
    status: string;
    conclusion: string | null;
}

interface CiJob {
    name: string;
    status: string;
    conclusion: string | null;
    steps: CiStep[];
}

interface CiState {
    runs: CiRun[];
    jobs: CiJob[];
    fetchedAt: number;
}

/** Icono + color Material por estado del run/step. */
const statusStyle = (status: string, conclusion: string | null): { icon: string; cls: string; label: string } => {
    if (status !== 'completed') {
        return status === 'in_progress'
            ? { icon: 'progress_activity', cls: 'text-amber-500', label: 'En curso' }
            : { icon: 'schedule', cls: 'text-ink-500', label: 'En cola' };
    }
    switch (conclusion) {
        case 'success': return { icon: 'check_circle', cls: 'text-emerald-500', label: 'En verde' };
        case 'failure': return { icon: 'cancel', cls: 'text-red-500', label: 'Fallo' };
        case 'cancelled': return { icon: 'block', cls: 'text-ink-500', label: 'Cancelado' };
        case 'skipped': return { icon: 'skip_next', cls: 'text-ink-500', label: 'Omitido' };
        default: return { icon: 'help', cls: 'text-ink-500', label: 'Sin conclusión' };
    }
};

/** Los pasos de plantilla de GitHub (setup/post/job) no aportan: fuera. */
const isInterestingStep = (name: string): boolean =>
    !/^(Set up |Post |Complete job|Run actions\/)/.test(name);

const gh = async (path: string): Promise<unknown> => {
    const res = await fetch(`https://api.github.com${path}`, {
        headers: { Accept: 'application/vnd.github+json' },
    });
    if (!res.ok) throw new Error(`GitHub API ${res.status}`);
    return res.json();
};

const loadCi = async (): Promise<CiState> => {
    const runsRes = await gh(`${API}?per_page=6`) as { workflow_runs?: CiRun[] };
    const runs = runsRes.workflow_runs ?? [];
    let jobs: CiJob[] = [];
    const firstRun = runs[0];
    if (firstRun) {
        try {
            const jobsRes = await gh(`${API}/${firstRun.id}/jobs?per_page=5`) as { jobs?: CiJob[] };
            jobs = jobsRes.jobs ?? [];
        } catch { /* sin steps no bloqueamos el resto */ }
    }
    return { runs, jobs, fetchedAt: Date.now() };
};

export const CiStatus = () => {
    const [state, setState] = useState<CiState | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const refresh = useCallback(async (force = false) => {
        if (!force) {
            try {
                const cached = JSON.parse(sessionStorage.getItem(CI_CACHE_KEY) || 'null') as CiState | null;
                if (cached && Date.now() - cached.fetchedAt < CACHE_TTL) {
                    setState(cached);
                    setLoading(false);
                    return;
                }
            } catch { /* caché corrupta → refetch */ }
        }
        setLoading(true);
        setError(null);
        try {
            const next = await loadCi();
            setState(next);
            sessionStorage.setItem(CI_CACHE_KEY, JSON.stringify(next));
        } catch (e) {
            const msg = (e as Error).message || '';
            setError(
                msg.includes('403')
                    ? 'Límite de peticiones de GitHub alcanzado (60/h sin token). Espera unos minutos o pulsa Actualizar.'
                    : 'No se pudo consultar el estado de GitHub Actions. Comprueba la conexión.',
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { void refresh(); }, [refresh]);

    const latest = state?.runs[0];
    const steps = (state?.jobs ?? []).flatMap(j => j.steps).filter(s => isInterestingStep(s.name));

    return (
        <Card
            icon="integration_instructions"
            title="Integración Continua (GitHub Actions)"
            sub={`Último estado de lint, tests y build en ${REPO}`}
            action={
                <button type="button" onClick={() => void refresh(true)} disabled={loading} aria-busy={loading} className={`${BTN} h-9 px-3.5 bg-surface border border-line text-ink hover:bg-surface-3`}>
                    <span className="material-symbols-outlined" style={{ fontSize: 15 }} aria-hidden="true">refresh</span>
                    {loading ? 'Actualizando…' : 'Actualizar'}
                </button>
            }
        >
            {loading && !state && <Loading text="Consultando GitHub Actions…" />}

            {!loading && error && !state && (
                <Empty icon="cloud_off" title="Sin estado del CI" sub={error} />
            )}

            {state && state.runs.length === 0 && (
                <Empty icon="rocket_launch" title="Sin ejecuciones" sub="El workflow de CI aún no se ha ejecutado en GitHub." />
            )}

            {latest && (
                <div className="space-y-4">
                    {/* ── Resultado destacado ── */}
                    <div className="flex items-start gap-3.5 p-4 rounded-xl border border-line/30 bg-canvas">
                        <span className={`material-symbols-outlined ${statusStyle(latest.status, latest.conclusion).cls}`} style={{ fontSize: 30 }} aria-hidden="true">
                            {statusStyle(latest.status, latest.conclusion).icon}
                        </span>
                        <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                                <p className="font-extrabold text-sm text-ink truncate">{latest.name}</p>
                                <span className="text-[11px] font-bold text-ink-500">#{latest.run_number}</span>
                                <span className={`text-[11px] font-extrabold uppercase tracking-wider ${statusStyle(latest.status, latest.conclusion).cls}`}>
                                    {statusStyle(latest.status, latest.conclusion).label}
                                </span>
                                {error && <span className="text-[11px] font-bold text-amber-600">· datos no actualizados</span>}
                            </div>
                            <p className="text-xs text-ink-700 mt-1 truncate">{latest.display_title}</p>
                            <p className="text-[11px] text-ink-500 mt-1">
                                Rama <span className="font-bold">{latest.head_branch}</span> · {rel(latest.updated_at)}
                            </p>
                            <a href={latest.html_url} target="_blank" rel="noreferrer" className={`${BTN} mt-2.5 h-8 px-3 bg-brand text-white hover:opacity-90`}>
                                <span className="material-symbols-outlined" style={{ fontSize: 14 }} aria-hidden="true">open_in_new</span>
                                Ver ejecución
                            </a>
                        </div>
                    </div>

                    {/* ── Pasos de la última ejecución ── */}
                    {steps.length > 0 && (
                        <div>
                            <p className="text-[11px] font-extrabold uppercase tracking-wider text-ink-500 mb-2">Pasos de la última ejecución</p>
                            <ul className="space-y-1.5">
                                {steps.map(s => {
                                    const st = statusStyle(s.status, s.conclusion);
                                    return (
                                        <li key={s.name} className="flex items-center gap-2.5 px-3 py-2 rounded-lg border border-line/20 bg-surface">
                                            <span className={`material-symbols-outlined ${st.cls}`} style={{ fontSize: 16 }} aria-hidden="true">{st.icon}</span>
                                            <span className="text-xs text-ink-700 flex-1 truncate">{s.name}</span>
                                            <span className={`text-[10px] font-bold uppercase ${st.cls}`}>{st.label}</span>
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                    )}

                    {/* ── Historial reciente ── */}
                    {state.runs.length > 1 && (
                        <div>
                            <p className="text-[11px] font-extrabold uppercase tracking-wider text-ink-500 mb-2">Ejecuciones anteriores</p>
                            <ul className="space-y-1.5">
                                {state.runs.slice(1).map(r => {
                                    const st = statusStyle(r.status, r.conclusion);
                                    return (
                                        <li key={r.id} className="flex items-center gap-2.5 px-3 py-2 rounded-lg border border-line/20">
                                            <span className={`material-symbols-outlined ${st.cls}`} style={{ fontSize: 16 }} aria-hidden="true">{st.icon}</span>
                                            <span className="text-xs text-ink-700 flex-1 truncate">{r.name} #{r.run_number}</span>
                                            <span className="text-[11px] text-ink-500">{rel(r.updated_at)}</span>
                                            <a href={r.html_url} target="_blank" rel="noreferrer" aria-label={`Ver ejecución ${r.name} #${r.run_number} en GitHub`} className="material-symbols-outlined text-ink-500 hover:text-brand" style={{ fontSize: 16 }} title="Ver en GitHub"><span aria-hidden="true">open_in_new</span></a>
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                    )}
                </div>
            )}
        </Card>
    );
};
