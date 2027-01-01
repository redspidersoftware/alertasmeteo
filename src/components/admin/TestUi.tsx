import { useId, type ReactNode } from 'react';

/* ══════════════ SECCIÓN DE TESTS ══════════════ */

export const TestSection = ({ icon, title, sub, children }: { icon: string; title: string; sub: string; children: ReactNode }) => (
    <div className="bg-surface rounded-2xl border border-line/30 shadow-sm overflow-hidden">
        <div className="px-5 py-4 bg-gradient-to-r from-surface-3 to-surface border-b border-line/30 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-brand/15 flex items-center justify-center flex-shrink-0">
                <span className="material-symbols-outlined text-brand-ink" style={{ fontSize: 20 }} aria-hidden="true">{icon}</span>
            </div>
            <div>
                <p className="font-extrabold text-sm text-ink leading-tight">{title}</p>
                <p className="text-xs text-ink-500 leading-tight mt-0.5">{sub}</p>
            </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-line/20">
            {children}
        </div>
    </div>
);

export interface TestResult { loading: boolean; ok?: boolean; msg: string }

interface SelectField {
    label: string;
    value: string;
    onChange: (v: string) => void;
    options: { value: string; label: string }[];
}

interface TestCardProps {
    badge: string;
    badgeClass: string;
    title: string;
    desc: string;
    btnClass: string;
    label: string;
    onClick: () => void;
    result?: TestResult | undefined;
    /** Dos selects controlados (sin ids del DOM) */
    select?: SelectField | undefined;
    select2?: SelectField | undefined;
    isImage?: boolean | undefined;
}

export const TestCard = ({ badge, badgeClass, title, desc, btnClass, label, onClick, result, select, select2, isImage }: TestCardProps) => {
    const uid = useId();
    const val1 = select ? (select.value || select.options[0]?.value || '') : '';
    const val2 = select2 ? (select2.value || select2.options[0]?.value || '') : '';
    const select1Id = `${uid}-select1`;
    const select2Id = `${uid}-select2`;

    return (
        <div className="p-5 hover:bg-canvas/50 transition-colors flex flex-col justify-between">
            <div>
                <div className="flex items-center gap-2 mb-2">
                    <span className={`text-[11px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded ${badgeClass}`}>{badge}</span>
                    <span className="font-extrabold text-sm text-ink">{title}</span>
                </div>
                <p className="text-xs text-ink-500 leading-relaxed mb-3">{desc}</p>

                {select && (
                    <div className="mb-2">
                        <label htmlFor={select1Id} className="text-xs font-bold text-ink-700 block mb-1">{select.label}</label>
                        <select id={select1Id} value={val1} onChange={e => select.onChange(e.target.value)}
                            className="w-full h-10 px-2 rounded-xl border border-line bg-canvas text-xs outline-none focus:border-brand focus:ring-2 focus:ring-brand transition-all">
                            {(select.options.length ? select.options : [{ value: '', label: 'No hay datos disponibles' }]).map(o => (
                                <option key={o.value} value={o.value}>{o.label}</option>
                            ))}
                        </select>
                    </div>
                )}
                {select2 && (
                    <div className="mb-3">
                        <label htmlFor={select2Id} className="text-xs font-bold text-ink-700 block mb-1">{select2.label}</label>
                        <select id={select2Id} value={val2} onChange={e => select2.onChange(e.target.value)}
                            className="w-full h-10 px-2 rounded-xl border border-line bg-canvas text-xs outline-none focus:border-brand focus:ring-2 focus:ring-brand transition-all">
                            {(select2.options.length ? select2.options : [{ value: '', label: 'No hay datos disponibles' }]).map(o => (
                                <option key={o.value} value={o.value}>{o.label}</option>
                            ))}
                        </select>
                    </div>
                )}
            </div>

            <div>
                <button type="button" onClick={onClick} disabled={result?.loading} aria-busy={result?.loading}
                    className={`w-full py-2.5 rounded-xl text-white text-xs font-bold transition-all disabled:opacity-50 active:scale-[.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 ${btnClass}`}>
                    {result?.loading ? <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" />Ejecutando...</span> : label}
                </button>

                {result && !result.loading && (
                    <div role={result.ok ? 'status' : 'alert'} className={`mt-3 p-2.5 rounded-xl text-xs border break-all transition-all ${result.ok ? 'bg-[var(--ok-tint)] text-[var(--ok-ink)] border-[var(--ok-border)]' : 'bg-[var(--err-tint)] text-[var(--err-ink)] border-[var(--err-border)]'}`}>
                        <div className="flex items-center justify-between gap-1 mb-1 font-bold text-[11px]">
                            <span><span aria-hidden="true" className="mr-1">{result.ok ? '✓' : '✗'}</span>{result.ok ? 'Resultado' : 'Fallo'}</span>
                            {result.msg && !isImage && (
                                <button type="button" onClick={() => void navigator.clipboard?.writeText(result.msg)}
                                    className="text-[10px] px-1.5 py-0.5 rounded bg-surface/60 hover:bg-surface border border-line/30 text-ink-700 font-semibold"
                                    title="Copiar texto">
                                    Copiar
                                </button>
                            )}
                        </div>
                        {isImage && result.ok ? (
                            <img src={result.msg} alt="Mapa de alertas" className="w-full rounded-lg shadow-sm" />
                        ) : (
                            <pre className="whitespace-pre-wrap max-h-48 overflow-y-auto font-mono text-[11px] leading-relaxed select-all">{result.msg}</pre>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
};
