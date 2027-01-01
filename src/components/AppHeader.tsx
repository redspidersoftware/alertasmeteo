import { motion } from 'framer-motion';
import { AnimatedCount } from './AnimatedCount';
import { severityLabel } from '../theme/severity';
import { formatRelativeTime } from '../utils/relativeTime';

interface AppHeaderProps {
    eyebrow: string;
    title: string;
    alertCount: number;
    topSeverity: string | null;
    lastUpdatedAt: number | null;
    now: number;
    refreshing: boolean;
    loading: boolean;
    onRefresh: () => void;
    darkMode: boolean;
    onToggleDarkMode: () => void;
}

/**
 * Cabecera global de la vista principal: identifica la sección y resume el
 * estado (severidad máxima + nº de alertas + última actualización + refresh).
 * Sticky dentro de <main>, con fondo traslúcido para que el contenido
 * pase por debajo con efecto cristal.
 */
export const AppHeader = ({
    eyebrow,
    title,
    alertCount,
    topSeverity,
    lastUpdatedAt,
    now,
    refreshing,
    loading,
    onRefresh,
    darkMode,
    onToggleDarkMode,
}: AppHeaderProps) => {
    const sevTint = topSeverity ? `var(--sev-${topSeverity}-tint)` : undefined;
    const sevInk = topSeverity ? `var(--sev-${topSeverity}-ink)` : undefined;
    const sevColor = topSeverity ? `var(--sev-${topSeverity})` : undefined;

    return (
        <header className="sticky top-0 z-30 py-3 bg-canvas/90 backdrop-blur-md border-b border-line/20 flex items-center justify-between gap-3">
            <motion.div
                key={title}
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                className="min-w-0"
            >
                <p className="text-[10px] font-bold uppercase tracking-widest text-ink-500 truncate">
                    {eyebrow}
                </p>
                <h1 className="text-base sm:text-lg font-extrabold text-brand-ink tracking-tight truncate leading-tight">
                    {title}
                </h1>
            </motion.div>

            <div className="flex items-center gap-2 flex-shrink-0">
                {alertCount > 0 && topSeverity && (
                    <span
                        className="hidden sm:inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-extrabold tracking-wider whitespace-nowrap"
                        style={{ backgroundColor: sevTint, color: sevInk }}
                    >
                        <span
                            aria-hidden="true"
                            className="w-2 h-2 rounded-full animate-pulse"
                            style={{ backgroundColor: sevColor }}
                        />
                        <span className="sr-only">{alertCount} alertas activas, severidad máxima:</span>
                        <AnimatedCount value={alertCount} />
                        <span className="hidden sm:inline">
                            · {severityLabel(topSeverity ?? undefined)}
                        </span>
                    </span>
                )}

                <span aria-live="polite" className="hidden md:inline text-[11px] font-bold text-ink-500 tabular-nums whitespace-nowrap">
                    {loading
                        ? 'Cargando…'
                        : lastUpdatedAt !== null
                            ? `Actualizado ${formatRelativeTime(lastUpdatedAt, now)}`
                            : 'Sin actualizar'}
                </span>

                <button
                    type="button"
                    onClick={onRefresh}
                    disabled={refreshing || loading}
                    aria-label={refreshing ? 'Actualizando alertas…' : 'Actualizar alertas ahora'}
                    aria-busy={refreshing}
                    className="flex items-center justify-center w-9 h-9 rounded-xl border border-line/40 text-brand-ink hover:bg-surface-2 transition-all disabled:opacity-50"
                >
                    <span className={`material-symbols-outlined text-lg ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true">
                        refresh
                    </span>
                </button>

                <button
                    type="button"
                    onClick={onToggleDarkMode}
                    className="md:hidden flex items-center justify-center w-9 h-9 rounded-xl border border-line/40 text-brand-ink hover:bg-surface-2 transition-colors"
                    title={darkMode ? 'Modo claro' : 'Modo oscuro'}
                    aria-label={darkMode ? 'Desactivar modo oscuro' : 'Activar modo oscuro'}
                >
                    <span className="material-symbols-outlined text-lg" aria-hidden="true">
                        {darkMode ? 'light_mode' : 'dark_mode'}
                    </span>
                </button>
            </div>
        </header>
    );
};
