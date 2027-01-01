import { motion, AnimatePresence } from 'framer-motion';
import { ADMIN_HEX } from '../../../theme/admin';
import { fmtDT, rel, expiresSoon, sev } from '../helpers';
import { BTN, inputCls, Card, Loading, Empty, SearchBox, Field, StatChip } from '../AdminUi';
import { useAdmin } from '../AdminContext';

export const AlertasTab = () => {
    const { users, usersLoading, alerts, wStats, alertsLoading, weatherError, wForm, setWForm, openAlert, setOpenAlert, alertQuery, setAlertQuery, alertLimit, setAlertLimit, postal, postalProgress, setPreviewAlert, loadUsers, loadWeather, loadPostalCodes } = useAdmin();

            const q = alertQuery.trim().toLowerCase();
            const alertList = q
                ? alerts.filter(a => `${a.event} ${a.area_desc || ''} ${a.headline || ''} ${a.aemet_id || a.id}`.toLowerCase().includes(q))
                : alerts;
            const shown = alertList.slice(0, alertLimit);
            return (
            <div className="space-y-5">
                <Card icon="filter_alt" title="Filtros" sub="Busca por zona o tipo de fenómeno (búsqueda parcial)">
                    <div className="grid sm:grid-cols-2 xl:grid-cols-5 gap-3 items-end">
                        <Field label="Severidad" htmlFor="alert-severity">
                            <select id="alert-severity" value={wForm.severity} onChange={e => setWForm(f => ({ ...f, severity: e.target.value }))} className={inputCls}>
                                <option value="">Todas</option><option value="Extreme">Extrema</option><option value="Severe">Severa</option>
                                <option value="Moderate">Moderada</option><option value="Minor">Leve</option>
                            </select>
                        </Field>
                        <Field label="Estado" htmlFor="alert-active">
                            <select id="alert-active" value={wForm.active} onChange={e => setWForm(f => ({ ...f, active: e.target.value }))} className={inputCls}>
                                <option value="true">Activas</option><option value="false">Archivadas</option>
                            </select>
                        </Field>
                        <Field label="Zona" htmlFor="alert-zone">
                            <input id="alert-zone" type="text" value={wForm.area} onChange={e => setWForm(f => ({ ...f, area: e.target.value }))}
                                placeholder="Ej: costa, A Mariña..." className={inputCls} />
                        </Field>
                        <Field label="Máx. resultados" htmlFor="alert-limit">
                            <input id="alert-limit" type="number" min={1} max={500} value={wForm.limit} onChange={e => setWForm(f => ({ ...f, limit: e.target.value }))} className={inputCls} />
                        </Field>
                        <button type="button" onClick={() => loadWeather(true, wForm)} disabled={alertsLoading} aria-busy={alertsLoading}
                            className={`${BTN} h-11 px-5 bg-brand text-white shadow hover:brightness-110`}>
                            {alertsLoading ? 'Buscando...' : <><span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">search</span>Buscar</>}
                        </button>
                    </div>
                </Card>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    <StatChip label="Extremas" value={wStats.extreme} color={ADMIN_HEX.err} />
                    <StatChip label="Severas" value={wStats.severe} color={ADMIN_HEX.severe} />
                    <StatChip label="Moderadas" value={wStats.moderate} color={ADMIN_HEX.warn} />
                    <StatChip label="Leves" value={wStats.minor} color={ADMIN_HEX.minor} />
                    <StatChip label="Total" value={wStats.total} color={ADMIN_HEX.neutral} />
                </div>

                <Card icon="warning" title="Alertas meteorológicas" sub={`${alertList.length} de ${alerts.length} resultados · pulsa una fila para desplegar`} pad={false}>
                    <div className="p-4 border-b border-line/30">
                        <SearchBox value={alertQuery} onChange={v => { setAlertQuery(v); setAlertLimit(20); }} label="Buscar alertas"
                            placeholder="Buscar por título, zona o ID..." />
                    </div>
                    {weatherError && (
                        <div role="alert" className="mx-4 mt-4 bg-[var(--err-tint)] border border-[var(--err-border)] rounded-xl px-4 py-3 flex items-center gap-2">
                            <span className="material-symbols-outlined text-[var(--err-ink)]" style={{ fontSize: 17 }} aria-hidden="true">error</span>
                            <p className="text-xs text-[var(--err-ink)] flex-1">No se pudieron cargar las alertas: {weatherError}</p>
                            <button type="button" onClick={() => loadWeather(true, wForm)} disabled={alertsLoading} aria-busy={alertsLoading}
                                className={`${BTN} px-3 py-1.5 bg-surface border border-line text-ink-700 hover:border-brand/60`}>
                                {alertsLoading ? 'Reintentando…' : 'Reintentar'}
                            </button>
                        </div>
                    )}
                    {alertsLoading ? <Loading rows={5} text="Consultando el servicio AEMET..." /> : alerts.length === 0 ? (
                        <Empty icon="weather_sunny" title="Sin resultados" sub="Prueba a cambiar los filtros de búsqueda" />
                    ) : alertList.length === 0 ? (
                        <Empty icon="search_off" title="Sin coincidencias" sub={`Ninguna alerta coincide con "${alertQuery}"`} />
                    ) : (
                        <div className="divide-y divide-line/20">
                            {shown.map(a => {
                                const s = sev(a.severity);
                                const open = openAlert === a.id;
                                return (
                                    <div key={a.id}>
                                        <button type="button" onClick={() => setOpenAlert(open ? null : a.id)}
                                            aria-expanded={open} aria-controls={`alert-detail-${a.id}`}
                                            className="w-full text-left px-5 py-3.5 flex items-center gap-3 hover:bg-canvas transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand">
                                            <span className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: s.bg }}>
                                                <span className="material-symbols-outlined" style={{ fontSize: 19, color: s.fg }} aria-hidden="true">{s.icon}</span>
                                            </span>
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <p className="text-sm font-bold text-ink">{a.event}</p>
                                                    <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full" style={{ background: s.bg, color: s.fg }}>{s.label}</span>
                                                </div>
                                                <p className="text-xs text-ink-500 truncate">{a.area_desc || 'España'}</p>
                                            </div>
                                            <div className="text-right flex-shrink-0 hidden sm:block">
                                                <p className={`text-xs font-bold ${expiresSoon(a.expires) ? 'text-[var(--warn-ink)]' : 'text-ink-500'}`}>{expiresSoon(a.expires) ? <span aria-hidden="true">⚡ </span> : null}Expira {fmtDT(a.expires)}</p>
                                                <p className="text-[11px] text-ink-500">Recibida {rel(a.created_at)}</p>
                                            </div>
                                            <span className="material-symbols-outlined text-ink-500 transition-transform" style={{ fontSize: 20, transform: open ? 'rotate(180deg)' : 'none' }} aria-hidden="true">expand_more</span>
                                        </button>
                                        <AnimatePresence initial={false}>
                                            {open && (
                                                <motion.div id={`alert-detail-${a.id}`} role="region" aria-label={`Detalle de ${a.event}`} initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                                                    transition={{ duration: .22 }} className="overflow-hidden bg-canvas">
                                                    <div className="px-5 py-4 grid md:grid-cols-2 gap-4 border-t border-line/30">
                                                        <div>
                                                            <p className="text-[11px] font-bold uppercase tracking-wider text-ink-500 mb-1">Descripción</p>
                                                            <p className="text-xs text-ink-700 leading-relaxed">{a.description || '—'}</p>
                                                        </div>
                                                        <div>
                                                            <p className="text-[11px] font-bold uppercase tracking-wider text-ink-500 mb-1">Instrucciones</p>
                                                            <p className="text-xs text-ink-700 leading-relaxed">{a.instruction || '—'}</p>
                                                        </div>
                                                        <div className="md:col-span-2 flex flex-wrap gap-4 text-xs text-ink-500">
                                                            <span><strong className="text-ink-700">Efectiva:</strong> {fmtDT(a.effective)}</span>
                                                            <span><strong className="text-ink-700">Expira:</strong> {fmtDT(a.expires)}</span>
                                                            <span className="font-mono"><strong className="font-sans text-ink-700">ID:</strong> {a.aemet_id || a.id}</span>
                                                        </div>
                                                        <div className="md:col-span-2">
                                                            <button type="button" onClick={() => {
                                                                if (postal.length === 0 && !postalProgress.loading) void loadPostalCodes();
                                                                if (users.length === 0 && !usersLoading) void loadUsers();
                                                                setPreviewAlert(a);
                                                            }}
                                                                className={`${BTN} px-3.5 py-2 bg-brand text-white shadow hover:brightness-110`}>
                                                                <span className="material-symbols-outlined" style={{ fontSize: 15 }} aria-hidden="true">groups</span>Ver quién la recibe
                                                            </button>
                                                        </div>
                                                    </div>
                                                </motion.div>
                                            )}
                                        </AnimatePresence>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                    {alertList.length > shown.length && (
                        <div className="px-5 py-3.5 border-t border-line/20 bg-canvas flex items-center justify-between gap-3 flex-wrap">
                            <p className="text-xs text-ink-500">
                                Mostrando {shown.length} de {alertList.length} alertas
                            </p>
                            <button type="button" onClick={() => setAlertLimit(l => l + 20)}
                                className={`${BTN} px-4 py-2 bg-surface-3 text-ink-700 hover:bg-surface-2`}>
                                <span className="material-symbols-outlined" style={{ fontSize: 15 }} aria-hidden="true">expand_more</span>
                                Mostrar 20 más
                            </button>
                        </div>
                    )}
                </Card>
            </div>
            );
    
};
