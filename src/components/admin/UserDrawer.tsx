import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { fmtDT, fmtD, rel, sev, ch, alertZoneKeys } from './helpers';
import { BTN } from './AdminUi';
import { useAdmin } from './AdminContext';

export const UserDrawer = () => {
    const { alerts, logs, postal, postalProgress, testResult, workerAlerts, selUser, setSelUser, drawerRef, askThenRun, handleDeleteUser, loadPostalCodes, runTest } = useAdmin();

            if (!selUser) return null;
            const u = selUser;
            const zone = postal.find(p => p.postal_code === u.postalCode)?.aemet_zone_name || '';
            // Comparación normalizada (acentos/mayúsculas): normalizeZone + alertZoneKeys
            const zoneKeys = zone ? alertZoneKeys(zone) : [];
            const zoneAlerts = zoneKeys.length > 0
                ? alerts.filter(a => alertZoneKeys(a.area_desc).some(k => zoneKeys.includes(k)))
                : [];
            const target = zoneAlerts[0] || alerts[0] || workerAlerts[0];
            const targetId = target?.aemet_id || target?.id || '';
            const userLogs = logs.filter(l => (l.users?.email || l.recipient || '') === u.email).slice(0, 6);
            const mailRes = testResult[`u-mail-${u.id}`];
            const pushRes = testResult[`u-push-${u.id}`];

            const dataCell = (label: string, value: ReactNode) => (
                <div className="p-3 rounded-xl bg-canvas border border-line/30 min-w-0">
                    <p className="text-xs font-bold uppercase tracking-wider text-ink-500">{label}</p>
                    <p className="text-xs font-extrabold text-ink mt-1 truncate" title={typeof value === 'string' ? value : undefined}>{value}</p>
                </div>
            );

            return (
                <motion.aside ref={drawerRef} tabIndex={-1} initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }}
                    transition={{ type: 'tween', duration: .22, ease: 'easeOut' }}
                    className="absolute right-0 top-0 h-full w-full sm:max-w-[440px] bg-surface shadow-2xl flex flex-col outline-none"
                    role="dialog" aria-modal="true" aria-label={`Ficha de ${u.email}`}>
                    <header className="px-5 py-4 bg-gradient-to-r from-brand to-brand-500 text-white flex items-start gap-3 flex-shrink-0">
                        <div className="w-11 h-11 rounded-full bg-white/20 flex items-center justify-center font-extrabold text-lg flex-shrink-0">
                            {(u.name || u.email || '?').charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1">
                            <p className="font-extrabold leading-tight truncate">{u.name || 'Sin nombre'}</p>
                            <p className="text-xs text-white truncate">{u.email}</p>
                            <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                                <span className={`text-xs font-extrabold px-2 py-0.5 rounded-full ${u.isVerified ? 'bg-green-800 text-white' : 'bg-white/15 text-white'}`}>
                                    {u.isVerified ? '✓ Verificado' : 'Sin verificar'}
                                </span>
                                <span className="text-xs font-extrabold px-2 py-0.5 rounded-full bg-white/15 text-white font-mono">
                                    {u.postalCode || 'sin CP'}
                                </span>
                            </div>
                        </div>
                        <button type="button" onClick={() => setSelUser(null)} aria-label="Cerrar ficha"
                            className="hover:bg-white/20 rounded-lg p-1 transition-colors flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
                            <span className="material-symbols-outlined" style={{ fontSize: 20 }} aria-hidden="true">close</span>
                        </button>
                    </header>

                    <div className="flex-1 overflow-y-auto p-5 space-y-5">
                        <div className="grid grid-cols-2 gap-3">
                            {dataCell('Teléfono', u.phone || '—')}
                            {dataCell('Idioma', (u.language || 'es').toUpperCase())}
                            {dataCell('Alta', fmtD(u.createdAt))}
                            {dataCell('Preferencias', `${u.preferredSeverities.length} niveles · ${u.preferredEventTypes.length} eventos`)}
                        </div>

                        <section>
                            <h4 className="text-[11px] font-bold uppercase tracking-wider text-ink-500 mb-2">Zona AEMET y alertas activas</h4>
                            {!u.postalCode ? (
                                <div className="p-3.5 rounded-xl bg-[var(--warn-tint)] border border-[var(--warn-border)] text-xs text-[var(--warn-ink)]">
                                    Este usuario no tiene código postal: no recibe alertas por zona.
                                </div>
                            ) : postal.length === 0 ? (
                                <button type="button" onClick={() => void loadPostalCodes()} disabled={postalProgress.loading}
                                    className={`${BTN} h-10 px-4 bg-surface border border-line text-brand-ink hover:border-brand/50`}>
                                    <span className="material-symbols-outlined" style={{ fontSize: 15 }} aria-hidden="true">download</span>
                                    {postalProgress.loading ? 'Descargando zonas…' : 'Cargar zonas AEMET para ver su zona'}
                                </button>
                            ) : !zone ? (
                                <div className="p-3.5 rounded-xl bg-[var(--err-tint)] border border-[var(--err-border)] text-xs text-[var(--err-ink)]">
                                    El CP <strong className="font-mono">{u.postalCode}</strong> no está asignado a ninguna zona: este usuario no recibiría alertas.
                                </div>
                            ) : (
                                <div className="space-y-2">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <span className="material-symbols-outlined text-brand-ink" style={{ fontSize: 15 }} aria-hidden="true">location_on</span>
                                        <p className="text-xs font-extrabold text-ink">{zone}</p>
                                        <span className="text-[11px] text-ink-500">· {zoneAlerts.length} alerta{zoneAlerts.length === 1 ? '' : 's'} activa{zoneAlerts.length === 1 ? '' : 's'}</span>
                                    </div>
                                    {zoneAlerts.length === 0 ? (
                                        <p className="p-3 rounded-xl bg-canvas border border-line/30 text-xs text-ink-500">
                                            Su zona está tranquila ahora mismo: no hay alertas activas.
                                        </p>
                                    ) : zoneAlerts.slice(0, 4).map(a => {
                                        const s = sev(a.severity);
                                        return (
                                            <div key={a.id} className="flex items-center gap-2.5 p-2.5 rounded-xl border border-line/30 bg-canvas">
                                                <span className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: s.bg }}>
                                                    <span className="material-symbols-outlined" style={{ fontSize: 15, color: s.fg }} aria-hidden="true">{s.icon}</span>
                                                </span>
                                                <div className="min-w-0 flex-1">
                                                    <p className="text-xs font-bold text-ink truncate">{a.event}</p>
                                                    <p className="text-[11px] text-ink-500">Expira {fmtDT(a.expires)}</p>
                                                </div>
                                                <span className="text-xs font-extrabold px-1.5 py-0.5 rounded-full flex-shrink-0" style={{ background: s.bg, color: s.fg }}>{s.label}</span>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </section>

                        <section>
                            <h4 className="text-[11px] font-bold uppercase tracking-wider text-ink-500 mb-2">Preferencias de notificación</h4>
                            <div className="flex flex-wrap gap-1.5">
                                {u.preferredSeverities.length === 0 && u.preferredEventTypes.length === 0 ? (
                                    <p className="text-xs text-ink-500">Sin preferencias guardadas</p>
                                ) : (
                                    <>
                                        {u.preferredSeverities.map(sv => {
                                            const s = sev(sv);
                                            return <span key={sv} className="text-[11px] font-extrabold px-2 py-1 rounded-full" style={{ background: s.bg, color: s.fg }}>{s.label}</span>;
                                        })}
                                        {u.preferredEventTypes.map(ev => (
                                            <span key={ev} className="text-[11px] font-bold px-2 py-1 rounded-full bg-surface-2 text-ink-700">{ev}</span>
                                        ))}
                                    </>
                                )}
                            </div>
                        </section>

                        <section>
                            <h4 className="text-[11px] font-bold uppercase tracking-wider text-ink-500 mb-2">Últimas notificaciones</h4>
                            {userLogs.length === 0 ? (
                                <p className="p-3 rounded-xl bg-canvas border border-line/30 text-xs text-ink-500">
                                    Sin registros visibles. Entra por la pestaña Usuarios para cargar el historial completo.
                                </p>
                            ) : (
                                <div className="flex flex-col gap-1.5">
                                    {userLogs.map(l => {
                                        const c = ch(l.type);
                                        return (
                                            <div key={l.id} className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-canvas border border-line/25">
                                                <span className="w-6 h-6 rounded-md flex items-center justify-center flex-shrink-0" style={{ background: c.bg }}>
                                                    <span className="material-symbols-outlined" style={{ fontSize: 13, color: c.fg }} aria-hidden="true">{c.icon}</span>
                                                </span>
                                                <p className="text-xs font-semibold text-ink-700 truncate flex-1">{c.label}{l.alert_id ? ` · ${l.alert_id.slice(0, 18)}` : ''}</p>
                                                <span className="text-[11px] text-ink-500 flex-shrink-0">{rel(l.created_at)}</span>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </section>
                    </div>

                    <footer className="p-4 border-t border-line/30 flex-shrink-0 space-y-2.5">
                        <div className="grid grid-cols-2 gap-2.5">
                            <button type="button" onClick={async () => {
                                if (!targetId) return;
                                await askThenRun(`Se enviará una alerta de prueba por email a ${u.email}. ¿Continuar?`,
                                    () => runTest(`u-mail-${u.id}`, '/test-email', { id: targetId, email: u.email }));
                            }} disabled={!targetId || mailRes?.loading} aria-busy={mailRes?.loading}
                            title={targetId ? 'Envía una alerta activa por email a este usuario' : 'No hay alertas activas para probar'}
                            className={`${BTN} h-10 bg-channel-email text-white hover:brightness-110`}>
                                {mailRes?.loading
                                    ? <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" />Enviando…</span>
                                    : <><span className="material-symbols-outlined" style={{ fontSize: 15 }} aria-hidden="true">mail</span>Email de prueba</>}
                            </button>
                            <button type="button" onClick={async () => {
                                if (!targetId) return;
                                await askThenRun(`Se enviará una notificación push de prueba a ${u.email}. ¿Continuar?`,
                                    () => runTest(`u-push-${u.id}`, '/test-push-notification', { userId: u.id, alertId: targetId }));
                            }} disabled={!targetId || pushRes?.loading} aria-busy={pushRes?.loading}
                            title={targetId ? 'Envía una alerta activa por push a este usuario' : 'No hay alertas activas para probar'}
                            className={`${BTN} h-10 bg-channel-push text-white hover:brightness-110`}>
                                {pushRes?.loading
                                    ? <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" />Enviando…</span>
                                    : <><span className="material-symbols-outlined" style={{ fontSize: 15 }} aria-hidden="true">notifications_active</span>Push de prueba</>}
                            </button>
                        </div>
                        {mailRes && !mailRes.loading && (
                            <p role={mailRes.ok ? 'status' : 'alert'} className={`text-[11px] font-semibold px-3 py-2 rounded-xl border break-words ${mailRes.ok ? 'bg-[var(--ok-tint)] text-[var(--ok-ink)] border-[var(--ok-border)]' : 'bg-[var(--err-tint)] text-[var(--err-ink)] border-[var(--err-border)]'}`}>
                                <span className="font-bold">Email: </span>{mailRes.msg.replace(/\s+/g, ' ').slice(0, 200)}
                            </p>
                        )}
                        {pushRes && !pushRes.loading && (
                            <p role={pushRes.ok ? 'status' : 'alert'} className={`text-[11px] font-semibold px-3 py-2 rounded-xl border break-words ${pushRes.ok ? 'bg-[var(--ok-tint)] text-[var(--ok-ink)] border-[var(--ok-border)]' : 'bg-[var(--err-tint)] text-[var(--err-ink)] border-[var(--err-border)]'}`}>
                                <span className="font-bold">Push: </span>{pushRes.msg.replace(/\s+/g, ' ').slice(0, 200)}
                            </p>
                        )}
                        <button type="button" onClick={() => handleDeleteUser(u)}
                            className={`${BTN} h-10 w-full bg-[var(--err-tint)] border border-[var(--err-border)] text-[var(--err-ink)] hover:brightness-95 dark:hover:brightness-125`}>
                            <span className="material-symbols-outlined" style={{ fontSize: 15 }} aria-hidden="true">delete</span>Eliminar usuario
                        </button>
                    </footer>
                </motion.aside>
            );
    
};
