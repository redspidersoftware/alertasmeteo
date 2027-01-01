import { useRef, useState } from 'react';
import { downloadCsv, normalizeZone } from './helpers';
import type { PostalMapping } from './types';
import { BTN } from './AdminUi';

/* ══════════════ A5 · IMPORT / EXPORT DE CÓDIGOS POSTALES ══════════════ */

interface Props {
    postal: PostalMapping[];
    /** Guarda un CP (reutiliza la acción existente del worker) */
    onSave: (m: PostalMapping) => Promise<void>;
    onProgress?: (done: number, total: number) => void;
    /** Resumen de una importación completada (para la auditoría del panel) */
    onImported?: (r: { ok: number; unchanged: number; failed: number; total: number }) => void;
}

/** Parsea un CSV con separador `;` o `,`, con o sin cabecera. Devuelve filas válidas. */
const parseCsv = (text: string): PostalMapping[] => {
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (lines.length === 0) return [];
    const sep = (lines[0] ?? '').includes(';') ? ';' : ',';
    const out: PostalMapping[] = [];
    for (const line of lines) {
        const cells = line.split(sep).map(c => c.trim().replace(/^"|"$/g, ''));
        if (cells.length < 2) continue;
        // Detecta y descarta la cabecera
        const first = (cells[0] ?? '').toLowerCase();
        if (first === 'postal_code' || first === 'codigo' || first === 'código' || first === 'cp') continue;
        const pc = cells[0] ?? '';
        const zone = cells[1] ?? '';
        const province = cells[2] ?? '';
        if (!/^\d{5}$/.test(pc)) continue;
        if (!zone) continue;
        out.push({ postal_code: pc, aemet_zone_name: zone, province: province || '' });
    }
    return out;
};

export const PostalTools = ({ postal, onSave, onProgress, onImported }: Props) => {
    const fileRef = useRef<HTMLInputElement>(null);
    const [importing, setImporting] = useState(false);
    const [result, setResult] = useState<{ ok: number; unchanged: number; failed: number; total: number } | null>(null);
    // Importación masiva: primero parseamos y pedimos confirmación explícita
    // (puede sobreescribir cientos de zonas) antes de tocar la base.
    const [pending, setPending] = useState<PostalMapping[] | null>(null);

    const handleExport = () => {
        if (postal.length === 0) return;
        const rows: (string | number)[][] = [
            ['postal_code', 'aemet_zone_name', 'province'],
            ...postal.map(p => [p.postal_code, p.aemet_zone_name, p.province]),
        ];
        downloadCsv(`codigos-postales-meteoalerta-${new Date().toISOString().slice(0, 10)}.csv`, rows);
    };

    const handleFile = async (file: File) => {
        setResult(null);
        try {
            const text = await file.text();
            const rows = parseCsv(text);
            if (rows.length === 0) {
                setResult({ ok: 0, unchanged: 0, failed: 0, total: 0 });
                return;
            }
            // Solo pide confirmación con las filas que realmente van a escribirse
            const existing = new Set(postal.map(p => p.postal_code));
            const toWrite = rows.filter(r => !(
                existing.has(r.postal_code) &&
                normalizeZone(r.aemet_zone_name) === normalizeZone(
                    postal.find(p => p.postal_code === r.postal_code)?.aemet_zone_name || '')
            ));
            if (toWrite.length === 0) {
                setResult({ ok: 0, unchanged: rows.length, failed: 0, total: rows.length });
                return;
            }
            setPending(rows);
        } finally {
            if (fileRef.current) fileRef.current.value = '';
        }
    };

    const runImport = async (rows: PostalMapping[]) => {
        setPending(null);
        setImporting(true);
        setResult(null);
        try {
            const existing = new Set(postal.map(p => p.postal_code));
            let ok = 0; let unchanged = 0; let failed = 0;
            // Importa secuencialmente para no saturar el worker
            for (const r of rows) {
                // Si el CP ya existe pero la zona normalizada difiere, lo re-guarda (corrige acentos)
                if (existing.has(r.postal_code) && normalizeZone(r.aemet_zone_name) === normalizeZone(
                    postal.find(p => p.postal_code === r.postal_code)?.aemet_zone_name || '')) {
                    unchanged++;
                    onProgress?.(ok + unchanged + failed, rows.length);
                    continue;
                }
                try {
                    await onSave(r);
                    ok++;
                } catch {
                    failed++;
                }
                onProgress?.(ok + unchanged + failed, rows.length);
            }
            setResult({ ok, unchanged, failed, total: rows.length });
            // Auditoría: antes una importación masiva de CP no dejaba rastro
            if (ok > 0 || failed > 0) onImported?.({ ok, unchanged, failed, total: rows.length });
        } finally {
            setImporting(false);
        }
    };

    return (
        <div className="flex flex-col gap-3 p-4 rounded-xl bg-canvas border border-line/30">
            <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="min-w-0">
                    <p className="text-xs font-extrabold text-ink">Importar / exportar CSV</p>
                    <p className="text-[11px] text-ink-500 mt-0.5">
                        Columnas: <span className="font-mono">codigo_postal; zona_aemet; provincia</span> · el import corrige zonas mal escritas
                    </p>
                </div>
                <div className="flex gap-2 flex-shrink-0">
                    <button type="button" onClick={handleExport} disabled={postal.length === 0}
                        className={`${BTN} px-3.5 py-2 bg-surface border border-line text-ink-700 hover:border-brand/60 hover:text-brand-ink`}>
                        <span className="material-symbols-outlined" style={{ fontSize: 15 }} aria-hidden="true">download</span>Exportar
                    </button>
                    <button type="button" onClick={() => fileRef.current?.click()} disabled={importing} aria-busy={importing}
                        className={`${BTN} px-3.5 py-2 bg-brand text-white shadow hover:brightness-110`}>
                        {importing
                            ? <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" />Importando…</span>
                            : <><span className="material-symbols-outlined" style={{ fontSize: 15 }} aria-hidden="true">upload</span>Importar</>}
                    </button>
                </div>
            </div>

            <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden"
                onChange={e => { const f = e.target.files?.[0]; if (f) void handleFile(f); }} />

            {pending && (
                <div className="flex flex-col gap-2.5 p-3.5 rounded-xl bg-[var(--warn-tint)] border border-[var(--warn-border)]">
                    <div className="flex items-start gap-2">
                        <span className="material-symbols-outlined text-[var(--warn-ink)]" style={{ fontSize: 17 }} aria-hidden="true">warning</span>
                        <div className="min-w-0">
                            <p className="text-xs font-extrabold text-[var(--warn-ink)]">
                                Se van a escribir {pending.length} código{pending.length === 1 ? '' : 's'} postal{pending.length === 1 ? '' : 'es'}
                            </p>
                            <p className="text-[11px] text-ink-500 mt-0.5">
                                Los CP existentes con otra zona se sobreescribirán. Esta acción no se puede deshacer desde el panel.
                            </p>
                        </div>
                    </div>
                    <div className="flex gap-2 justify-end">
                        <button type="button" onClick={() => setPending(null)} disabled={importing}
                            className={`${BTN} px-3.5 py-2 bg-surface border border-line text-ink-700 hover:border-brand/60`}>
                            Cancelar
                        </button>
                        <button type="button" onClick={() => void runImport(pending)} disabled={importing}
                            className={`${BTN} px-3.5 py-2 bg-brand text-white shadow hover:brightness-110`}>
                            <span className="material-symbols-outlined" style={{ fontSize: 15 }} aria-hidden="true">upload</span>Importar {pending.length}
                        </button>
                    </div>
                </div>
            )}

            {importing && onProgress && (
                <p role="status" aria-live="polite" className="text-[11px] font-semibold text-brand-ink">Procesando registros…</p>
            )}
            {result && !importing && (
                <p role={result.failed > 0 || result.total === 0 ? 'alert' : 'status'} className={`text-[11px] font-semibold px-3 py-2 rounded-xl border ${result.failed > 0
                    ? 'bg-[var(--err-tint)] text-[var(--err-ink)] border-[var(--err-border)]'
                    : result.ok > 0
                        ? 'bg-[var(--ok-tint)] text-[var(--ok-ink)] border-[var(--ok-border)]'
                        : 'bg-[var(--warn-tint)] text-[var(--warn-ink)] border-[var(--warn-border)]'}`}>
                    {result.total === 0
                        ? 'El archivo no contiene filas válidas (formato: cp; zona; provincia).'
                        : `${result.ok} guardado${result.ok === 1 ? '' : 's'} · ${result.unchanged} sin cambios · ${result.failed} fallido${result.failed === 1 ? '' : 's'} · ${result.total} filas leídas`}
                </p>
            )}
        </div>
    );
};
