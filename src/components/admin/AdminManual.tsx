import { useMemo, useRef } from 'react';
import { motion } from 'framer-motion';
import { marked } from 'marked';
import { useModalFocus } from '../../hooks/useModalFocus';
import { BTN } from './AdminUi';
// Fuente única de verdad: el Markdown de la raíz del repo, incrustado en el
// bundle en tiempo de build (sin fetch y sin duplicar el contenido).
import manualMd from '../../../MANUAL_ADMIN.md?raw';

const REPO_BLOB = 'https://github.com/redspidersoftware/alertasmeteo/blob/main/';

/** Slug al estilo GitHub para los anclas del índice ("1. Acceso y sesión" → "1-acceso-y-sesión"). */
const slugify = (text: string) =>
    text
        .replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&')
        .toLowerCase()
        .trim()
        .replace(/[^\p{L}\p{N}\s-]/gu, '')
        .replace(/\s+/g, '-');

/**
 * Prepara el HTML del manual para el panel:
 * - IDs en los títulos para que funcione el índice (marked ya no los añade);
 * - enlaces a otros documentos del repo → página en GitHub (no existen como ruta web);
 * - enlaces externos → pestaña nueva.
 */
const toPanelHtml = (md: string): string => {
    let html = marked.parse(md, { gfm: true, async: false });
    html = html.replace(/<h([23])>([\s\S]*?)<\/h\1>/g, (_m, level: string, inner: string) =>
        `<h${level} id="${slugify(inner)}">${inner}</h${level}>`);
    html = html.replace(/<a href="(?!https?:|#)([^"]+)"/g,
        `<a href="${REPO_BLOB}$1" target="_blank" rel="noreferrer"`);
    html = html.replace(/<a href="https?:([^"]*)"(?! target)/g,
        `<a href="https:$1" target="_blank" rel="noreferrer"`);
    return html;
};

interface Props {
    onClose: () => void;
}

/** Visor del MANUAL_ADMIN.md dentro del panel (botón "Manual" de la cabecera). */
export const AdminManual = ({ onClose }: Props) => {
    const panelRef = useRef<HTMLDivElement>(null);
    useModalFocus(true, onClose, panelRef);
    const html = useMemo(() => toPanelHtml(manualMd), []);

    return (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/50 backdrop-blur-sm"
            onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
            <motion.div ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="manual-title"
                initial={{ scale: 0.96, y: 14 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.96, y: 14 }}
                className="w-full max-w-4xl h-[86vh] flex flex-col bg-surface rounded-3xl shadow-2xl overflow-hidden outline-none">
                <div className="px-5 sm:px-6 py-4 bg-gradient-to-r from-brand to-brand-500 text-white flex items-center justify-between flex-shrink-0">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <span className="material-symbols-outlined" style={{ fontSize: 22 }} aria-hidden="true">menu_book</span>
                        <div className="min-w-0">
                            <h2 id="manual-title" className="font-extrabold truncate">Manual del administrador</h2>
                            <p className="text-xs text-white truncate">MeteoAlerta · cómo operar el panel</p>
                        </div>
                    </div>
                    <button type="button" onClick={onClose} aria-label="Cerrar el manual"
                        className="hover:bg-white/20 rounded-lg p-1 transition-colors flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
                        <span className="material-symbols-outlined" style={{ fontSize: 20 }} aria-hidden="true">close</span>
                    </button>
                </div>
                <div className="flex-1 overflow-y-auto overscroll-contain px-5 sm:px-8 py-6 bg-canvas">
                    <article className="admin-manual" dangerouslySetInnerHTML={{ __html: html }} />
                </div>
                <div className="px-5 py-3 border-t border-line/30 bg-surface flex items-center justify-between gap-3 flex-shrink-0">
                    <p className="text-[11px] text-ink-500 truncate">
                        Fuente: <span className="font-mono font-bold">MANUAL_ADMIN.md</span> del repositorio (se actualiza en cada release)
                    </p>
                    <button type="button" onClick={onClose}
                        className={`${BTN} px-4 py-2 bg-surface border border-line text-ink-700 hover:border-brand/60 hover:text-brand-ink flex-shrink-0`}>
                        Cerrar
                    </button>
                </div>
            </motion.div>
        </motion.div>
    );
};
