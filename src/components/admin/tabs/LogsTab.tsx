import { ADMIN_HEX } from '../../../theme/admin';
import type { NotifLog } from '../types';
import { fmtDT, ch } from '../helpers';
import { BTN, inputCls, Card, Loading, Field, StatChip } from '../AdminUi';
import { DataTable } from '../DataTable';
import { useAdmin } from '../AdminContext';

export const LogsTab = () => {
    const { logs, lStats, logsLoading, logsError, lForm, setLForm, loadLogs } = useAdmin();
    return (
            <div className="space-y-5">
                <Card icon="filter_alt" title="Filtros" sub="Filtra el historial de notificaciones enviadas">
                    <div className="grid sm:grid-cols-2 xl:grid-cols-5 gap-3 items-end">
                        <Field label="Canal" htmlFor="logs-type">
                            <select id="logs-type" value={lForm.type} onChange={e => setLForm(f => ({ ...f, type: e.target.value }))} className={inputCls}>
                                <option value="">Todos</option><option value="email">Email</option>
                                <option value="telegram">Telegram</option><option value="push">Push</option>
                            </select>
                        </Field>
                        <Field label="Desde" htmlFor="logs-from">
                            <input id="logs-from" type="date" value={lForm.from} onChange={e => setLForm(f => ({ ...f, from: e.target.value }))} className={inputCls} />
                        </Field>
                        <Field label="Hasta" htmlFor="logs-to">
                            <input id="logs-to" type="date" value={lForm.to} onChange={e => setLForm(f => ({ ...f, to: e.target.value }))} className={inputCls} />
                        </Field>
                        <Field label="Máx. resultados" htmlFor="logs-limit">
                            <input id="logs-limit" type="number" min={1} max={500} value={lForm.limit} onChange={e => setLForm(f => ({ ...f, limit: e.target.value }))} className={inputCls} />
                        </Field>
                        <button type="button" onClick={() => loadLogs(true, lForm)} disabled={logsLoading} aria-busy={logsLoading}
                            className={`${BTN} h-11 px-5 bg-brand text-white shadow hover:brightness-110`}>
                            {logsLoading ? 'Buscando...' : <><span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">search</span>Buscar</>}
                        </button>
                    </div>
                </Card>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <StatChip label="Email" value={lStats.email} color={ADMIN_HEX.minor} />
                    <StatChip label="Telegram" value={lStats.telegram} color={ADMIN_HEX.telegram} />
                    <StatChip label="Push" value={lStats.push} color={ADMIN_HEX.push} />
                    <StatChip label="Total" value={lStats.total} color={ADMIN_HEX.neutral} />
                </div>

                <Card icon="notifications" title="Historial de notificaciones" sub={`${logs.length} registros mostrados`} pad={false}>
                    {logsError && (
                        <div role="alert" className="mx-4 mt-4 bg-[var(--err-tint)] border border-[var(--err-border)] rounded-xl px-4 py-3 flex items-center gap-2">
                            <span className="material-symbols-outlined text-[var(--err-ink)]" style={{ fontSize: 17 }} aria-hidden="true">error</span>
                            <p className="text-xs text-[var(--err-ink)] flex-1">No se pudo cargar el historial: {logsError}</p>
                            <button type="button" onClick={() => loadLogs(true, lForm)} disabled={logsLoading}
                                className={`${BTN} px-3 py-1.5 bg-surface border border-line text-ink-700 hover:border-brand/60`}>
                                {logsLoading ? 'Reintentando…' : 'Reintentar'}
                            </button>
                        </div>
                    )}
                    {logsLoading ? <Loading rows={5} text="Cargando notificaciones..." /> : (
                        <DataTable<NotifLog>
                            columns={[
                                {
                                    key: 'fecha', label: 'Fecha y hora', className: 'whitespace-nowrap',
                                    sortValue: l => l.created_at,
                                    render: l => <span className="text-xs text-ink-700">{fmtDT(l.created_at)}</span>,
                                },
                                {
                                    key: 'canal', label: 'Canal',
                                    sortValue: l => l.type,
                                    render: l => {
                                        const c = ch(l.type);
                                        return (
                                            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold px-2.5 py-1 rounded-full" style={{ background: c.bg, color: c.fg }}>
                                                <span className="material-symbols-outlined" style={{ fontSize: 13 }} aria-hidden="true">{c.icon}</span>{c.label}
                                            </span>
                                        );
                                    },
                                },
                                {
                                    key: 'destinatario', label: 'Destinatario',
                                    sortValue: l => l.users?.email || l.recipient || '',
                                    render: l => (
                                        <div className="min-w-0">
                                            <p className="font-bold text-ink text-xs truncate max-w-[180px]">{l.users?.email || l.recipient || '—'}</p>
                                            {l.users?.name && <p className="text-[11px] text-ink-500">{l.users.name}</p>}
                                        </div>
                                    ),
                                },
                                {
                                    key: 'alerta', label: 'Asunto / Alerta', className: 'hidden md:table-cell font-mono',
                                    sortValue: l => l.alert_id || '',
                                    render: l => <span className="text-xs text-ink-500 truncate max-w-[260px] block">{l.alert_id || '—'}</span>,
                                },
                            ]}
                            rows={logs}
                            rowKey={l => l.id}
                            pageSize={50}
                            emptyIcon="notifications_off"
                            emptyTitle="Sin registros"
                            emptySub="No hay notificaciones con ese filtro"
                            footer={(shown, total) => `${shown} en esta página · ${total} registros mostrados · ${lStats.total} en total`}
                        />
                    )}
                </Card>
            </div>
        );
};
