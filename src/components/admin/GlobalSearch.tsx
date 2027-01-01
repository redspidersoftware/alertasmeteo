import { useAdmin } from './AdminContext';

export const GlobalSearch = ({ mobile }: { mobile: boolean }) => {
    const { gSearch, setGSearch, gOpen, setGOpen, gResults } = useAdmin();
    return (
        <div className={`relative ${mobile
            ? 'md:hidden px-4 pt-3 pb-3 bg-gradient-to-r from-brand to-brand-500'
            : 'hidden md:block flex-1 max-w-[400px] mx-4'}`}>
            <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-white/70 z-10" style={{ fontSize: 17 }} aria-hidden="true">search</span>
                <input
                    type="search"
                    value={gSearch}
                    onChange={e => { setGSearch(e.target.value); setGOpen(true); }}
                    onFocus={() => setGOpen(true)}
                    onClick={() => setGOpen(true)}
                    placeholder="Buscar usuario, CP o alerta…"
                    aria-label="Buscar en el panel"
                    aria-expanded={gOpen && gResults !== null}
                    aria-controls="admin-search-results"
                    autoFocus={mobile}
                    className="w-full h-9 pl-9 pr-3 rounded-xl bg-white/15 border border-white/20 text-white text-sm placeholder-white outline-none focus:bg-surface focus:text-ink focus:placeholder-ink-500 focus:border-white focus:ring-2 focus:ring-white/70 transition-all" />
            </div>
            <p className="sr-only" role="status" aria-live="polite">
                {gOpen && gResults !== null ? `${gResults.reduce((n, g) => n + g.items.length, 0)} resultados` : ''}
            </p>
            {gOpen && gResults !== null && (
                <div id="admin-search-results" role="region" aria-label="Resultados de la búsqueda" className="absolute left-0 right-0 top-full mt-1.5 bg-surface rounded-2xl shadow-2xl border border-line/40 overflow-hidden max-h-[70vh] overflow-y-auto">
                    {gResults.length === 0 ? (
                        <div className="px-4 py-5 text-center">
                            <p className="text-xs font-bold text-ink-700">Sin resultados para «{gSearch.trim()}»</p>
                            <p className="text-[11px] text-ink-500 mt-1">Prueba con un email, un código postal (28001) o el nombre de una zona</p>
                        </div>
                    ) : gResults.map(group => (
                        <div key={group.group}>
                            <p className="px-4 pt-2.5 pb-1 text-xs font-extrabold uppercase tracking-wider text-ink-500 bg-canvas">{group.group}</p>
                            {group.items.map(it => (
                                <button key={it.id} type="button" onMouseDown={e => { e.preventDefault(); it.go(); }} onClick={() => it.go()}
                                    className="w-full text-left px-4 py-2.5 flex items-center gap-3 hover:bg-canvas transition-colors border-t border-line/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand">
                                    <span className="w-7 h-7 rounded-lg bg-brand/15 flex items-center justify-center flex-shrink-0">
                                        <span className="material-symbols-outlined text-brand-ink" style={{ fontSize: 15 }} aria-hidden="true">{it.icon}</span>
                                    </span>
                                    <div className="min-w-0 flex-1">
                                        <p className="text-xs font-bold text-ink truncate">{it.label}</p>
                                        {it.sub && <p className="text-[11px] text-ink-500 truncate">{it.sub}</p>}
                                    </div>
                                    <span className="material-symbols-outlined text-ink-500" style={{ fontSize: 16 }} aria-hidden="true">arrow_forward</span>
                                </button>
                            ))}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};
