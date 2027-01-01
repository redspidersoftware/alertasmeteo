import { motion } from 'framer-motion';

interface EmptyStateAction {
    label: string;
    onClick: () => void;
}

interface EmptyStateProps {
    /** Icono de Material Symbols */
    icon: string;
    title: string;
    description: string;
    primaryAction?: EmptyStateAction;
    secondaryAction?: EmptyStateAction;
    /** Tono del círculo del icono: marca por defecto, severidad para avisos */
    tone?: 'brand' | 'success';
}

/**
 * Estado vacío ilustrado: círculo con icono + título + descripción + CTA.
 * Sustituye a las listas vacías sin acción (antes solo texto).
 */
export const EmptyState = ({
    icon,
    title,
    description,
    primaryAction,
    secondaryAction,
    tone = 'brand',
}: EmptyStateProps) => (
    <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="bg-surface/60 border border-line/40 rounded-2xl p-8 text-center"
    >
        <div
            className={`mx-auto w-16 h-16 rounded-full flex items-center justify-center mb-4 ${
                tone === 'success' ? 'bg-[var(--sev-green-tint)]' : 'bg-brand/10'
            }`}
        >
            <span
                className={`material-symbols-outlined text-3xl ${
                    tone === 'success' ? 'text-[var(--sev-green-ink)]' : 'text-brand-ink'
                }`}
                style={{ fontVariationSettings: "'FILL' 1" }} aria-hidden="true">
                {icon}
            </span>
        </div>
        <h3 className="text-sm font-extrabold text-ink">{title}</h3>
        <p className="text-xs text-ink-500 mt-1.5 leading-relaxed max-w-[280px] mx-auto">
            {description}
        </p>
        {(primaryAction || secondaryAction) && (
            <div className="flex flex-wrap items-center justify-center gap-2 mt-5">
                {primaryAction && (
                    <button
                        type="button"
                        onClick={primaryAction.onClick}
                        className="ui-btn ui-btn-primary text-white text-xs font-bold px-4 py-2.5 rounded-xl active:scale-[0.98] transition-all"
                    >
                        {primaryAction.label}
                    </button>
                )}
                {secondaryAction && (
                    <button
                        type="button"
                        onClick={secondaryAction.onClick}
                        className="ui-btn text-xs font-bold px-4 py-2.5 rounded-xl bg-surface-2 text-brand-ink hover:bg-surface-3 transition-colors"
                    >
                        {secondaryAction.label}
                    </button>
                )}
            </div>
        )}
    </motion.div>
);
