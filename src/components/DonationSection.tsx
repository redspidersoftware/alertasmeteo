import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

interface DonationSectionProps {
    className?: string;
    isFixed?: boolean;
}

// Botón flotante de donaciones. Posicionamiento vía utilidades Tailwind
// (safe-area incluida) y colores vía design tokens; solo el color de
// marca de Buy Me a Coffee (#FFDD00) queda como hex fijo.
export const DonationSection = ({ isFixed = false }: DonationSectionProps) => {
    const [open, setOpen] = useState(false);

    if (!isFixed) return null;

    return (
        <div
            className="fixed right-4 bottom-[calc(76px+env(safe-area-inset-bottom))] z-40"
            onKeyDown={(e) => { if (e.key === 'Escape' && open) setOpen(false); }}
        >
            <AnimatePresence>
                {open && (
                    <motion.div
                        id="donation-panel"
                        role="region"
                        aria-label="Apoya el proyecto"
                        initial={{ opacity: 0, y: 10, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 10, scale: 0.95 }}
                        transition={{ duration: 0.2 }}
                        className="absolute bottom-14 right-0 w-[220px] flex flex-col gap-2.5 rounded-2xl bg-surface border border-line/40 p-4 shadow-xl"
                    >
                        <p className="m-0 text-[11px] font-bold uppercase tracking-wider text-ink-500">
                            <span aria-hidden="true">❤️</span> Apoya el proyecto
                        </p>

                        {/* Buy Me a Coffee */}
                        <a
                            href="https://buymeacoffee.com/alertasmeteo"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="ui-btn w-full h-[38px] rounded-[10px] bg-[#FFDD00] text-black text-[11px] tracking-wide no-underline hover:brightness-95 transition-[filter] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
                        >
                            <img src="https://cdn.buymeacoffee.com/buttons/bmc-new-btn-logo.svg" alt="" className="h-4" />
                            Buy Me a Coffee
                        </a>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Toggle button */}
            <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                onClick={() => setOpen(!open)}
                className={`w-12 h-12 rounded-full flex items-center justify-center text-xl shadow-lg border border-line/30 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas ${open ? 'bg-surface text-ink' : 'bg-[#FFDD00] text-black'}`}
                title="Apoya el proyecto"
                aria-label={open ? 'Cerrar donaciones' : 'Apoya el proyecto'}
                aria-expanded={open}
                aria-controls="donation-panel"
            >
                <span aria-hidden="true">{open ? '✕' : '☕'}</span>
            </motion.button>
        </div>
    );
};
