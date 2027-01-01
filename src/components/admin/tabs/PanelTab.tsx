import { motion } from 'framer-motion';
import { HealthBadge, BarChart, DonutChart } from '../../AdminWidgets';
import { STAT_GRAD, ADMIN_HEX } from '../../../theme/admin';
import type { ServiceHealth } from '../types';
import { fmtDT, rel, sev, ch } from '../helpers';
import { BTN, StatCard, Card, Loading, Empty } from '../AdminUi';
import { useAdmin } from '../AdminContext';

export const PanelTab = () => {
    const { panelLoading, panelError, stats, alerts, wStats, logs, lStats, postal, cfg, testResult, askConfirm, loadPanel, runTest, goto, services, downServices, coverage, notifDaily, userWeekly, logs30Stats } = useAdmin();
    const runServiceTest = async (svc: ServiceHealth) => {
        if (!svc.test) return;
        if (svc.test.confirm) {
            const ok = await askConfirm('Ejecutar test con envío real', svc.test.confirm, { confirmLabel: 'Ejecutar' });
            if (!ok) return;
        }
        void runTest(svc.test.id, svc.test.path);
    };

            const activeAlerts = alerts.slice(0, 6);
            return (
                <div className="space-y-5">
                    {panelError && (
                        <motion.div role="alert" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}
                            className="bg-[var(--err-tint)] border border-[var(--err-border)] rounded-2xl px-4 sm:px-5 py-3.5 flex flex-wrap items-center gap-3">
                            <span className="w-9 h-9 rounded-xl bg-surface flex items-center justify-center flex-shrink-0">
                                <span className="material-symbols-outlined text-[var(--err-ink)]" style={{ fontSize: 20 }} aria-hidden="true">cloud_off</span>
                            </span>
                            <div className="flex-1 min-w-[200px]">
                                <p className="text-xs font-extrabold text-[var(--err-ink)]">Datos parciales</p>
                                <p className="text-xs text-ink-500">{panelError}</p>
                            </div>
                            <button type="button" onClick={() => void loadPanel(true)} disabled={panelLoading} aria-busy={panelLoading}
                                className={`${BTN} px-3.5 py-2 bg-surface border border-line text-ink-700 hover:border-brand/60 hover:text-brand-ink`}>
                                <span className="material-symbols-outlined" style={{ fontSize: 15 }} aria-hidden="true">refresh</span>Reintentar
                            </button>
                        </motion.div>
                    )}

                    {downServices.length > 0 && (
                        <motion.div role="alert" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}
                            className="bg-[var(--err-tint)] border border-[var(--err-border)] rounded-2xl px-4 sm:px-5 py-3.5 flex flex-wrap items-center gap-3">
                            <span className="w-9 h-9 rounded-xl bg-surface flex items-center justify-center flex-shrink-0">
                                <span className="material-symbols-outlined text-[var(--err-ink)]" style={{ fontSize: 20 }} aria-hidden="true">error</span>
                            </span>
                            <div className="flex-1 min-w-[200px]">
                                <p className="text-xs font-extrabold text-[var(--err-ink)]">
                                    {downServices.length} servicio{downServices.length > 1 ? 's' : ''} caído{downServices.length > 1 ? 's' : ''}
                                </p>
                                <p className="text-xs text-ink-500">{downServices.map(s => s.label).join(' · ')}</p>
                            </div>
                            <button type="button" onClick={() => goto('tests')}
                                className={`${BTN} px-3.5 py-2 bg-surface border border-line text-ink-700 hover:border-brand/60 hover:text-brand-ink`}>
                                <span className="material-symbols-outlined" style={{ fontSize: 15 }} aria-hidden="true">science</span>Probar ahora
                            </button>
                        </motion.div>
                    )}

                    {postal.length > 0 && coverage.unmapped.length > 0 && (
                        <motion.button type="button" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} onClick={() => goto('codigos')}
                            className="w-full bg-[var(--warn-tint)] border border-[var(--warn-border)] rounded-2xl px-4 sm:px-5 py-3 flex items-center gap-3 text-left hover:brightness-[0.98] dark:hover:brightness-110 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas">
                            <span className="w-8 h-8 rounded-lg bg-surface flex items-center justify-center flex-shrink-0">
                                <span className="material-symbols-outlined text-[var(--warn-ink)]" style={{ fontSize: 18 }} aria-hidden="true">coverage</span>
                            </span>
                            <div className="flex-1 min-w-0">
                                <p className="text-xs font-extrabold text-[var(--warn-ink)]">
                                    {coverage.unmapped.length} alerta{coverage.unmapped.length > 1 ? 's' : ''} activa{coverage.unmapped.length > 1 ? 's' : ''} sin códigos postales que la reciban
                                </p>
                                <p className="text-xs text-ink-500 truncate">Cobertura actual: {coverage.pct}% de las alertas · pulsa para revisar el mapeo</p>
                            </div>
                            <span className="material-symbols-outlined text-[var(--warn-ink)] flex-shrink-0" style={{ fontSize: 18 }} aria-hidden="true">arrow_forward</span>
                        </motion.button>
                    )}

                    <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
                        <StatCard icon="warning" color={STAT_GRAD.orange} label="Alertas activas" value={wStats.total || alerts.length} hint="AEMET en tiempo real" />
                        <StatCard icon="group" color={STAT_GRAD.brand} label="Usuarios" value={stats?.total ?? '—'}
                            hint={stats ? `${stats.verified} verificados` : 'cargando'} spark={userWeekly.map(w => w.value)} sparkColor={ADMIN_HEX.brand} />
                        <StatCard icon="notifications" color={STAT_GRAD.cyan} label="Notificaciones" value={lStats.total}
                            hint={`${lStats.telegram} telegram · ${lStats.email} email · ${lStats.push} push`} spark={notifDaily.map(p => p.value)} sparkColor={ADMIN_HEX.cyan} />
                        <StatCard icon="wb_twilight" color={STAT_GRAD.green} label="Previsión diaria" value={cfg.daily_forecast_time || '—'} hint={`Último: ${cfg.last_daily_sent_id || 'ninguno'}`} />
                    </div>

                    <div className="grid lg:grid-cols-5 gap-5">
                        <div className="lg:col-span-3 space-y-5">
                            <Card icon="warning" title="Alertas activas" sub="Pulsa una fila para ver el detalle completo"
                                action={<button type="button" onClick={() => goto('alertas')} className={`${BTN} px-3 py-2 bg-surface-3 text-ink-700 hover:bg-surface-2`}>Ver todas</button>}>
                                {panelLoading ? <Loading rows={4} text="Cargando alertas activas..." /> : activeAlerts.length === 0 ? (
                                    <Empty icon="weather_sunny" title="Sin alertas activas" sub="Todo tranquilo por ahora" />
                                ) : (
                                    <div className="flex flex-col gap-2.5">
                                        {activeAlerts.map(a => {
                                            const s = sev(a.severity);
                                            return (
                                                <div key={a.id} className="flex items-center gap-3 p-3 rounded-xl border border-line/30 bg-canvas hover:border-brand/40 transition-colors">
                                                    <span className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: s.bg }}>
                                                        <span className="material-symbols-outlined" style={{ fontSize: 19, color: s.fg }} aria-hidden="true">{s.icon}</span>
                                                    </span>
                                                    <div className="min-w-0 flex-1">
                                                        <p className="text-sm font-bold text-ink truncate">{a.event}</p>
                                                        <p className="text-xs text-ink-500 truncate">{a.area_desc || 'España'}</p>
                                                    </div>
                                                    <span className="text-[11px] font-extrabold px-2 py-1 rounded-full flex-shrink-0" style={{ background: s.bg, color: s.fg }}>{s.label}</span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </Card>

                            <Card icon="monitor_heart" title="Servicios automatizados" sub="Qué hace cada tarea programada, cuándo se ejecutó por última vez y si está en marcha">
                                <div className="grid sm:grid-cols-2 gap-4">
                                    {services.map(svc => {
                                        const res = svc.test ? testResult[svc.test.id] : undefined;
                                        return (
                                            <div key={svc.id} className="p-5 rounded-2xl bg-canvas border border-line/40 min-w-0 flex flex-col gap-3">
                                                <div className="flex items-start gap-3 min-w-0">
                                                    <span className="w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: `${svc.color}1f` }}>
                                                        <span className="material-symbols-outlined" style={{ fontSize: 23, color: svc.color }} aria-hidden="true">{svc.icon}</span>
                                                    </span>
                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex items-center justify-between gap-2">
                                                            <p className="text-sm font-extrabold text-ink truncate">{svc.label}</p>
                                                            <HealthBadge state={svc.state} />
                                                        </div>
                                                        <p className="text-xs font-bold text-ink-700 mt-1">
                                                            Última ejecución: <span className="text-ink font-extrabold">{rel(svc.last)}</span>
                                                            <span className="text-ink-500 font-medium"> · {fmtDT(svc.last)}</span>
                                                        </p>
                                                    </div>
                                                </div>
                                                <p className="text-xs text-ink-500 leading-relaxed">{svc.desc}</p>
                                                <p className="text-xs text-ink-700 font-semibold flex items-center gap-1.5 mt-auto">
                                                    <span className="material-symbols-outlined text-brand-ink" style={{ fontSize: 14 }} aria-hidden="true">schedule</span>
                                                    {svc.hint}
                                                </p>
                                                <div className="flex items-center gap-2">
                                                    <button type="button" onClick={() => runServiceTest(svc)} disabled={!svc.test || res?.loading} aria-busy={res?.loading}
                                                        className={`${BTN} h-9 px-4 bg-surface border border-line text-ink-700 hover:border-brand/60 hover:text-brand-ink hover:shadow-sm`}>
                                                        {res?.loading
                                                            ? <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="w-3.5 h-3.5 border-2 border-brand/30 border-t-brand rounded-full animate-spin" />Probando…</span>
                                                            : <><span className="material-symbols-outlined" style={{ fontSize: 15 }} aria-hidden="true">bolt</span>Probar ahora</>}
                                                    </button>
                                                </div>
                                                {res && !res.loading && (
                                                    <p role={res.ok ? 'status' : 'alert'} className={`text-xs font-semibold px-3 py-2 rounded-xl border break-words ${res.ok
                                                        ? 'bg-[var(--ok-tint)] text-[var(--ok-ink)] border-[var(--ok-border)]'
                                                        : 'bg-[var(--err-tint)] text-[var(--err-ink)] border-[var(--err-border)]'}`}>
                                                        <span aria-hidden="true">{res.ok ? '✓ ' : '✗ '}</span>{res.msg.replace(/\s+/g, ' ').slice(0, 160)}
                                                    </p>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            </Card>

                            <Card icon="insights" title="Tendencias" sub="Últimos 30 días de notificaciones y altas de usuarios por semana">
                                <div className="grid md:grid-cols-2 gap-5">
                                    <div className="min-w-0">
                                        <div className="flex items-center justify-between gap-2 mb-3">
                                            <p className="text-xs font-extrabold text-ink-700">Notificaciones · 30 días</p>
                                            <div className="flex items-center gap-2.5 flex-wrap justify-end">
                                                <span className="flex items-center gap-1 text-xs font-bold text-ink-500"><span aria-hidden="true" className="w-2 h-2 rounded-sm" style={{ background: ADMIN_HEX.email }} />{logs30Stats.email} email</span>
                                                <span className="flex items-center gap-1 text-xs font-bold text-ink-500"><span aria-hidden="true" className="w-2 h-2 rounded-sm" style={{ background: ADMIN_HEX.telegram }} />{logs30Stats.telegram} tg</span>
                                                <span className="flex items-center gap-1 text-xs font-bold text-ink-500"><span aria-hidden="true" className="w-2 h-2 rounded-sm" style={{ background: ADMIN_HEX.push }} />{logs30Stats.push} push</span>
                                            </div>
                                        </div>
                                        <BarChart data={notifDaily} color={ADMIN_HEX.cyan} />
                                    </div>
                                    <div className="min-w-0 md:border-l md:border-line/30 md:pl-5">
                                        <div className="flex items-center justify-between gap-2 mb-3">
                                            <p className="text-xs font-extrabold text-ink-700">Altas de usuarios · 12 semanas</p>
                                            <p className="text-[11px] font-bold text-ink-500">{userWeekly.reduce((n, w) => n + w.value, 0)} nuevos</p>
                                        </div>
                                        <BarChart data={userWeekly} color={ADMIN_HEX.brand} />
                                    </div>
                                </div>
                            </Card>

                            <Card icon="donut_small" title="Distribución de alertas activas" sub="Reparto por nivel de severidad según AEMET">
                                {alerts.length === 0 ? (
                                    <Empty icon="weather_sunny" title="Sin alertas activas" />
                                ) : (
                                    <DonutChart
                                        centerValue={wStats.total || alerts.length}
                                        centerLabel="activas"
                                        slices={[
                                            { label: 'Extremas', value: wStats.extreme, color: ADMIN_HEX.err },
                                            { label: 'Severas', value: wStats.severe, color: ADMIN_HEX.severe },
                                            { label: 'Moderadas', value: wStats.moderate, color: ADMIN_HEX.warn },
                                            { label: 'Leves', value: wStats.minor, color: ADMIN_HEX.minor },
                                        ]}
                                    />
                                )}
                            </Card>
                        </div>

                        <div className="lg:col-span-2">
                            <Card icon="notifications" title="Actividad reciente" sub="Últimas notificaciones enviadas"
                                action={<button type="button" onClick={() => goto('notificaciones')} className={`${BTN} px-3 py-2 bg-surface-3 text-ink-700 hover:bg-surface-2`}>Historial</button>}>
                                {panelLoading ? <Loading rows={4} text="Cargando actividad reciente..." /> : logs.length === 0 ? (
                                    <Empty icon="notifications_off" title="Sin notificaciones" />
                                ) : (
                                    <div className="flex flex-col gap-2">
                                        {logs.map(l => {
                                            const c = ch(l.type);
                                            return (
                                                <div key={l.id} className="flex items-start gap-2.5 p-2.5 rounded-xl hover:bg-canvas transition-colors">
                                                    <span className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5" style={{ background: c.bg }}>
                                                        <span className="material-symbols-outlined" style={{ fontSize: 15, color: c.fg }} aria-hidden="true">{c.icon}</span>
                                                    </span>
                                                    <div className="min-w-0 flex-1">
                                                        <p className="text-xs font-bold text-ink truncate">{l.users?.email || l.recipient || '—'}</p>
                                                        <p className="text-[11px] text-ink-500 truncate">{l.alert_id || c.label}</p>
                                                    </div>
                                                    <span className="text-[11px] text-ink-500 flex-shrink-0">{rel(l.created_at)}</span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </Card>
                        </div>
                    </div>
                </div>
            );
    
};
