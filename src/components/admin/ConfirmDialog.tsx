import { useCallback, useRef } from 'react';
import { motion } from 'framer-motion';
import { useModalFocus } from '../../hooks/useModalFocus';

/* ══════════════ DIÁLOGO DE CONFIRMACIÓN ESTILIZADO ══════════════ */

export interface ConfirmRequest {
    title: string;
    message: string;
    confirmLabel?: string | undefined;
    /** true → botón de peligro en rojo (por defecto) */
    danger?: boolean | undefined;
    /** Resuelve la promesa devuelta por askConfirm (true = confirmado) */
    resolve: (ok: boolean) => void;
}

interface Props {
    request: ConfirmRequest | null;
}

/**
 * Sustituye a `window.confirm` con el design system del panel:
 * modal accesible (Escape cierra, foco atrapado con useModalFocus,
 * role="dialog" + aria-modal) y acciones claras.
 * El padre resuelve la promesa y limpia `request` al cerrar.
 */
export const ConfirmDialog = ({ request }: Props) => {
    const panelRef = useRef<HTMLDivElement>(null);

    const close = useCallback(() => request?.resolve(false), [request]);

    useModalFocus(!!request, close, panelRef);

    if (!request) return null;

    const danger = request.danger !== false;

    return (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
            <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 bg-black/50 backdrop-blur-sm"
                onMouseDown={close}
                aria-hidden="true"
            />
            <motion.div
                ref={panelRef}
                tabIndex={-1}
                role="dialog"
                aria-modal="true"
                aria-labelledby="confirm-title"
                initial={{ opacity: 0, scale: 0.94, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 8 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="relative w-full max-w-md bg-surface rounded-3xl shadow-2xl border border-line/40 overflow-hidden outline-none"
            >
                <div className="px-5 py-4 flex items-start gap-3 border-b border-line/30">
                    <span
                        className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                        style={{ background: danger ? 'var(--err-tint)' : 'var(--ok-tint)' }}
                    >
                        <span
                            className="material-symbols-outlined"
                            style={{ fontSize: 20, color: danger ? 'var(--err-ink)' : 'var(--ok-ink)' }} aria-hidden="true">
                            {danger ? 'warning' : 'check_circle'}
                        </span>
                    </span>
                    <div className="min-w-0">
                        <h3 id="confirm-title" className="font-extrabold text-sm text-ink leading-tight">{request.title}</h3>
                        <p className="text-xs text-ink-500 leading-relaxed mt-1 break-words">{request.message}</p>
                    </div>
                </div>
                <div className="px-5 py-4 flex gap-3 justify-end">
                    <button
                        type="button"
                        onClick={close}
                        className="inline-flex items-center justify-center gap-2 rounded-xl text-xs font-bold px-4 py-2.5 bg-surface-3 text-ink-700 hover:bg-surface-2 transition-all active:scale-[.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
                    >
                        Cancelar
                    </button>
                    <button
                        type="button"
                        onClick={() => request.resolve(true)}
                        className={`inline-flex items-center justify-center gap-2 rounded-xl text-xs font-bold px-4 py-2.5 text-white shadow hover:brightness-110 transition-all active:scale-[.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 ${danger ? 'bg-[var(--err-solid)]' : 'bg-brand'}`}
                    >
                        <span className="material-symbols-outlined" style={{ fontSize: 15 }} aria-hidden="true">
                            {danger ? 'delete' : 'check'}
                        </span>
                        {request.confirmLabel || 'Confirmar'}
                    </button>
                </div>
            </motion.div>
        </div>
    );
};
