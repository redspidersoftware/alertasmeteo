import { ADMIN_HEX } from '../../../theme/admin';
import { fmtDT, rel } from '../helpers';
import { BTN, inputCls, Card, Loading, Field, ConfigBlock } from '../AdminUi';
import { useAdmin } from '../AdminContext';
import { severityName } from '../../../theme/severity';

export const ConfigTab = () => {
    const { cfg, cfgLoading, cfgError, dirtyFields, savingBlock, markDirty, cfgDraft, setCfgDraft, askConfirm, notify, loadConfig, saveRawConfig, auditRef, saveConfigValues, auditEntries } = useAdmin();
    return (
            <Card icon="tune" title="Parámetros del Sistema" sub="Configuración del servicio de notificaciones (Cloudflare Worker)"
                action={dirtyFields.size > 0 ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-extrabold bg-[var(--warn-tint)] text-[var(--warn-ink)] border border-[var(--warn-border)]">
                        <span className="material-symbols-outlined" style={{ fontSize: 14 }} aria-hidden="true">edit_note</span>
                        {dirtyFields.size} cambio{dirtyFields.size > 1 ? 's' : ''} sin guardar
                    </span>
                ) : undefined}>
                {cfgLoading ? <Loading rows={4} text="Cargando configuración..." /> : cfgError && Object.keys(cfg).length === 0 ? (
                    <div role="alert" className="bg-[var(--err-tint)] border border-[var(--err-border)] rounded-xl px-4 py-3 flex items-center gap-2">
                        <span className="material-symbols-outlined text-[var(--err-ink)]" style={{ fontSize: 17 }} aria-hidden="true">error</span>
                        <p className="text-xs text-[var(--err-ink)] flex-1">
                            No se pudo cargar la configuración ({cfgError}). No se muestran valores para no confundirlos con la configuración real.
                        </p>
                        <button type="button" onClick={() => loadConfig(true)}
                            className={`${BTN} px-3 py-1.5 bg-surface border border-line text-ink-700 hover:border-brand/60`}>
                            Reintentar
                        </button>
                    </div>
                ) : (
                    <div className="space-y-7">
                        {cfgError && (
                            <div role="alert" className="bg-[var(--err-tint)] border border-[var(--err-border)] rounded-xl px-4 py-3 flex items-center gap-2">
                                <span className="material-symbols-outlined text-[var(--err-ink)]" style={{ fontSize: 17 }} aria-hidden="true">error</span>
                                <p className="text-xs text-[var(--err-ink)] flex-1">
                                    No se pudo actualizar la configuración (se muestran los últimos datos cargados): {cfgError}
                                </p>
                            </div>
                        )}
                        <ConfigBlock title="Previsión Diaria" icon="wb_twilight">
                            <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
                                <div className="flex-1">
                                    <Field label="Hora de envío (HH:mm)" htmlFor="cfg-daily-time">
                                        <input id="cfg-daily-time" type="time" value={cfgDraft.dailyTime}
                                            onChange={e => { setCfgDraft(p => ({ ...p, dailyTime: e.target.value })); markDirty('dailyTime'); }}
                                            className={inputCls} />
                                    </Field>
                                </div>
                                <button type="button" onClick={() => void saveConfigValues([['daily_forecast_time', cfgDraft.dailyTime || '']], 'Hora de la previsión diaria guardada', 'daily', ['dailyTime'])}
                                    disabled={savingBlock !== null} aria-busy={savingBlock === 'daily'}
                                    className={`${BTN} h-11 px-5 bg-brand text-white shadow hover:brightness-110 disabled:opacity-60`}>
                                    {savingBlock === 'daily' ? 'Guardando…' : 'Guardar'}
                                </button>
                            </div>
                            <p className="text-xs text-ink-500 mt-2.5 flex items-center gap-1.5">
                                <span aria-hidden="true" className="inline-block w-2 h-2 rounded-full" style={{ background: cfg.last_daily_sent_id ? ADMIN_HEX.ok : ADMIN_HEX.neutral }} />
                                Último envío: <strong className="text-ink">{cfg.last_daily_sent_id || 'Ninguno'}</strong>
                                {cfg.last_daily_sent_date && <span className="text-ink-500">· registrado {cfg.last_daily_sent_date}</span>}
                            </p>
                        </ConfigBlock>

                        <ConfigBlock title="Resumen Telegram" icon="send">
                            <p className="text-xs text-ink-500 mb-3">Horas (0-23, separadas por coma) y niveles de alerta que se envían al canal.</p>
                            <div className="grid sm:grid-cols-2 gap-4">
                                <Field label="Horas (ej: 9, 17)" htmlFor="cfg-tg-hours">
                                    <input id="cfg-tg-hours" type="text" value={cfgDraft.tgHours}
                                        onChange={e => { setCfgDraft(p => ({ ...p, tgHours: e.target.value })); markDirty('tgHours'); }}
                                        placeholder="9, 17" className={inputCls} />
                                </Field>
                                <Field label="Niveles de alerta" htmlFor="cfg-tg-red">
                                    <div className="flex gap-4 h-11 items-center">
                                        {(['red', 'orange', 'yellow'] as const).map(lvl => (
                                            <label key={lvl} className="flex items-center gap-1.5 text-sm font-semibold capitalize cursor-pointer">
                                                <input type="checkbox" checked={cfgDraft.tgLevels.includes(lvl)}
                                                    onChange={() => { markDirty('tgLevels'); setCfgDraft(p => ({
                                                        ...p,
                                                        tgLevels: p.tgLevels.includes(lvl) ? p.tgLevels.filter(x => x !== lvl) : [...p.tgLevels, lvl],
                                                    })); }}
                                                    className="rounded border-ink-500 text-brand-ink focus:ring-brand h-4 w-4" />
                                                {severityName(lvl)}
                                            </label>
                                        ))}
                                    </div>
                                </Field>
                            </div>
                            <button type="button" onClick={() => {
                                const hoursArr = cfgDraft.tgHours.split(',').map(s => parseInt(s.trim(), 10)).filter(n => !isNaN(n));
                                void saveConfigValues([['telegram_summary_hours', JSON.stringify(hoursArr)], ['telegram_summary_levels', JSON.stringify(cfgDraft.tgLevels)]], 'Configuración de Telegram guardada', 'tg', ['tgHours', 'tgLevels']);
                            }} disabled={savingBlock !== null} aria-busy={savingBlock === 'tg'}
                                className={`${BTN} mt-4 h-11 px-5 bg-channel-telegram text-white shadow hover:brightness-110 disabled:opacity-60`}>
                                {savingBlock === 'tg' ? 'Guardando…' : 'Guardar Config. Telegram'}
                            </button>
                        </ConfigBlock>

                        <ConfigBlock title="Frecuencia y Rendimiento AEMET" icon="network_check">
                            <p className="text-xs text-ink-500 mb-3">Ajusta la frecuencia de descarga de alertas para evitar bloqueos por límite de peticiones (429).</p>
                            <div className="grid sm:grid-cols-2 gap-4">
                                <Field label="Intervalo de comprobación (minutos)" htmlFor="cfg-aemet-interval">
                                    <input id="cfg-aemet-interval" type="number" min={1} max={60} value={cfgDraft.aemetInterval}
                                        onChange={e => { setCfgDraft(p => ({ ...p, aemetInterval: e.target.value })); markDirty('aemetInterval'); }}
                                        className={inputCls} />
                                </Field>
                                <Field label="Retraso tras error/429 (segundos)" htmlFor="cfg-aemet-retry">
                                    <input id="cfg-aemet-retry" type="number" min={1} max={10} value={cfgDraft.aemetRetry}
                                        onChange={e => { setCfgDraft(p => ({ ...p, aemetRetry: e.target.value })); markDirty('aemetRetry'); }}
                                        className={inputCls} />
                                </Field>
                            </div>
                            <button type="button" onClick={() => {
                                void saveConfigValues([['aemet_check_interval_minutes', cfgDraft.aemetInterval || '15'], ['aemet_retry_delay_seconds', cfgDraft.aemetRetry || '2']], 'Ajustes de AEMET guardados', 'aemet', ['aemetInterval', 'aemetRetry']);
                            }} disabled={savingBlock !== null} aria-busy={savingBlock === 'aemet'}
                                className={`${BTN} mt-4 h-11 px-5 bg-[#c2410c] text-white shadow hover:brightness-110 disabled:opacity-60`}>
                                {savingBlock === 'aemet' ? 'Guardando…' : 'Guardar Ajustes AEMET'}
                            </button>
                        </ConfigBlock>

                        <ConfigBlock title="Soporte y Contacto" icon="contact_support">
                            <p className="text-xs text-ink-500 mb-3">Destino de los mensajes de los formularios de contacto de la app (pestaña Información y Soporte y modal de reporte).</p>
                            <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
                                <div className="flex-1">
                                    <Field label="Email de destino" htmlFor="cfg-support-email">
                                        <input id="cfg-support-email" type="email" value={cfgDraft.supportEmail}
                                            onChange={e => { setCfgDraft(p => ({ ...p, supportEmail: e.target.value })); markDirty('supportEmail'); }}
                                            placeholder="ej: soporte@alertasmeteo.es" className={inputCls} />
                                    </Field>
                                </div>
                                <button type="button" onClick={() => {
                                    const v = (cfgDraft.supportEmail || '').trim();
                                    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { notify('err', 'Introduce un email válido'); return; }
                                    void saveConfigValues([['support_email', v]], 'Email de soporte guardado', 'support', ['supportEmail']);
                                }} disabled={savingBlock !== null} aria-busy={savingBlock === 'support'}
                                    className={`${BTN} h-11 px-5 bg-brand text-white shadow hover:brightness-110 disabled:opacity-60`}>
                                    {savingBlock === 'support' ? 'Guardando…' : 'Guardar'}
                                </button>
                            </div>
                            <p className="text-xs text-ink-500 mt-2.5">
                                Actual: <strong className="text-ink">{cfg.support_email || 'ochentainueve@gmail.com (por defecto)'}</strong>
                            </p>
                        </ConfigBlock>

                        <ConfigBlock title="Actividad del panel" icon="history">
                            <p className="text-xs text-ink-500 mb-3">Registro de las últimas acciones realizadas en el panel (borrados, cambios de configuración y CP). Se conservan las 100 más recientes.</p>
                            {auditEntries.length === 0 ? (
                                <div className="p-4 rounded-xl bg-canvas border border-line/30 text-center">
                                    <p className="text-xs font-bold text-ink-700">Sin actividad registrada</p>
                                    <p className="text-xs text-ink-500 mt-0.5">Las acciones que realices a partir de ahora aparecerán aquí</p>
                                </div>
                            ) : (
                                <div className="rounded-xl border border-line/30 overflow-hidden">
                                    <div className="max-h-[260px] overflow-y-auto divide-y divide-line/20">
                                        {auditEntries.map((e, i) => (
                                            <div key={`${e.t}-${i}`} className="flex items-start gap-3 px-3.5 py-2.5 hover:bg-canvas transition-colors">
                                                <span className="w-7 h-7 rounded-lg bg-brand/15 flex items-center justify-center flex-shrink-0 mt-0.5">
                                                    <span className="material-symbols-outlined text-brand-ink" style={{ fontSize: 14 }} aria-hidden="true">admin_panel_settings</span>
                                                </span>
                                                <div className="min-w-0 flex-1">
                                                    <p className="text-xs font-semibold text-ink break-words">{e.what}</p>
                                                    <p className="text-[11px] text-ink-500 mt-0.5">{e.who} · {fmtDT(e.t)} · {rel(e.t)}</p>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                    <div className="flex justify-end px-3.5 py-2.5 border-t border-line/20 bg-canvas">
                                        <button type="button" onClick={async () => {
                                            const ok = await askConfirm('Borrar registro de actividad', '¿Borrar todo el registro de actividad del panel? Esta acción no se puede deshacer.', { confirmLabel: 'Borrar' });
                                            if (!ok) return;
                                            void saveRawConfig('admin_audit_log', '[]');
                                            auditRef.current = [];
                                            notify('ok', 'Registro de actividad borrado');
                                        }}
                                            className={`${BTN} px-3 py-1.5 bg-surface border border-line text-[var(--err-ink)] hover:bg-[var(--err-tint)] hover:border-[var(--err-border)]`}>
                                            <span className="material-symbols-outlined" style={{ fontSize: 14 }} aria-hidden="true">delete_sweep</span>Borrar registro
                                        </button>
                                    </div>
                                </div>
                            )}
                        </ConfigBlock>
                    </div>
                )}
            </Card>
        );
};
