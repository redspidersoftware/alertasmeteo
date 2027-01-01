import { STAT_GRAD, ADMIN_HEX } from '../../../theme/admin';
import type { ZoneGap } from '../types';
import { TOTAL_POSTAL_PAGES } from '../types';
import { fmtDT, fmtD, expiresSoon, sev } from '../helpers';
import { BTN, StatCard, Card, Loading, Empty, SearchBox, StatChip } from '../AdminUi';
import { DataTable } from '../DataTable';
import { PostalTools } from '../PostalTools';
import { useAdmin } from '../AdminContext';

export const CodigosTab = () => {
    const { alerts, gapActive, gapArchived, gapsLoading, gapsError, gapSearch, setGapSearch, postal, setPostal, postalProgress, postalFailed, postalSearch, setPostalSearch, setPostalModal, callWorker, loadPostalCodes, loadZoneGaps, openAlertsForZone, deletePostal, uniqueZones, uniqueProvinces, postalFiltered, logAudit, goto, coverage, zoneGaps, zoneGapsFiltered, orphanZoneList } = useAdmin();
    return (
            <div className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <StatCard icon="pin_drop" color={STAT_GRAD.brand} label="Códigos postales" value={postal.length || '—'}
                        hint={postalProgress.loading ? `Cargando ${postalProgress.done}/${TOTAL_POSTAL_PAGES}` : 'base de datos AEMET'} />
                    <StatCard icon="map" color={STAT_GRAD.cyan} label="Zonas AEMET" value={uniqueZones.length || '—'} hint="provincias y zonas costeras" />
                    <StatCard icon="location_city" color={STAT_GRAD.orange} label="Provincias" value={uniqueProvinces.length || '—'} />
                </div>

                <PostalTools
                    postal={postal}
                    onImported={r => logAudit(`Importación CSV de CP: ${r.ok} guardados · ${r.unchanged} sin cambios · ${r.failed} fallidos (${r.total} filas leídas)`)}
                    onSave={async m => {
                        await callWorker({
                            action: 'save-postal-code',
                            params: { postal_code: m.postal_code, aemet_zone_name: m.aemet_zone_name, province: m.province, old_postal_code: m.postal_code },
                        });
                        setPostal(prev => {
                            const next = [...prev.filter(p => p.postal_code !== m.postal_code), m];
                            next.sort((a, b) => a.postal_code.localeCompare(b.postal_code));
                            return next;
                        });
                    }}
                />

                {postalFailed > 0 && (
                    <div className="bg-[var(--warn-tint)] border border-[var(--warn-border)] rounded-2xl px-4 sm:px-5 py-3.5 flex flex-wrap items-center gap-3">
                        <span className="w-9 h-9 rounded-xl bg-surface flex items-center justify-center flex-shrink-0">
                            <span className="material-symbols-outlined text-[var(--warn-ink)]" style={{ fontSize: 20 }} aria-hidden="true">cloud_off</span>
                        </span>
                        <div className="flex-1 min-w-[200px]">
                            <p className="text-xs font-extrabold text-[var(--warn-ink)]">
                                {postalFailed} de {TOTAL_POSTAL_PAGES} páginas fallaron al descargarse
                            </p>
                            <p className="text-xs text-ink-500">La base de códigos postales puede estar incompleta.</p>
                        </div>
                        <button type="button" onClick={() => void loadPostalCodes(true)} disabled={postalProgress.loading} aria-busy={postalProgress.loading}
                            className={`${BTN} px-3.5 py-2 bg-surface border border-line text-ink-700 hover:border-brand/60 hover:text-brand-ink disabled:opacity-60`}>
                            <span className="material-symbols-outlined" style={{ fontSize: 15 }} aria-hidden="true">refresh</span>Reintentar
                        </button>
                    </div>
                )}

                {postalProgress.loading && (
                    <div className="bg-surface rounded-2xl border border-line/30 shadow-sm p-5">
                        <div className="flex items-center justify-between mb-2.5">
                            <p role="status" className="text-xs font-bold text-ink-700 flex items-center gap-2">
                                <span aria-hidden="true" className="w-4 h-4 border-2 border-brand/30 border-t-brand rounded-full animate-spin inline-block" />
                                Descargando la base de datos completa…
                            </p>
                            <p className="text-xs font-extrabold text-brand-ink">{postalProgress.done}/{TOTAL_POSTAL_PAGES}</p>
                        </div>
                        <div className="h-2 rounded-full bg-surface-2 overflow-hidden" role="progressbar" aria-label="Descarga de códigos postales" aria-valuemin={0} aria-valuemax={TOTAL_POSTAL_PAGES} aria-valuenow={postalProgress.done}>
                            <div className="h-full bg-gradient-to-r from-brand to-brand-500 transition-all duration-300"
                                style={{ width: `${(postalProgress.done / TOTAL_POSTAL_PAGES) * 100}%` }} />
                        </div>
                    </div>
                )}

                <Card icon="health_and_safety" title="Cobertura de alertas"
                    sub="Alertas activas cuyas zonas AEMET no tienen ningún código postal asignado y errores de la base"
                    action={
                        <button type="button" onClick={() => goto('mapa')}
                            className={`${BTN} px-3 py-2 bg-surface-3 text-ink-700 hover:bg-surface-2`}>
                            <span className="material-symbols-outlined" style={{ fontSize: 15 }} aria-hidden="true">map</span>Ver en el mapa
                        </button>
                    }>
                    {postal.length > 0 && alerts.length > 0 && (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
                            <StatChip label="% cubierta" value={coverage.pct} color={coverage.pct === 100 ? ADMIN_HEX.ok : coverage.pct >= 90 ? ADMIN_HEX.warn : ADMIN_HEX.err} />
                            <StatChip label="Sin CP" value={coverage.unmapped.length} color={coverage.unmapped.length > 0 ? ADMIN_HEX.err : ADMIN_HEX.ok} />
                            <StatChip label="CP inválidos" value={coverage.invalid.length} color={coverage.invalid.length > 0 ? ADMIN_HEX.warn : ADMIN_HEX.ok} />
                            <StatChip label="Duplicados" value={coverage.duplicates.length} color={coverage.duplicates.length > 0 ? ADMIN_HEX.warn : ADMIN_HEX.ok} />
                        </div>
                    )}

                    {alerts.length === 0 || postal.length === 0 ? (
                        <Empty icon={postalProgress.loading ? 'hourglass_empty' : 'fact_check'}
                            title={postalProgress.loading ? 'Cargando la base de códigos postales…' : 'Datos incompletos'}
                            sub={postalProgress.loading
                                ? `Descargando CP ${postalProgress.done}/${TOTAL_POSTAL_PAGES}`
                                : `Faltan ${alerts.length === 0 ? 'las alertas activas' : ''}${alerts.length === 0 && postal.length === 0 ? ' y ' : ''}${postal.length === 0 ? 'los códigos postales' : ''}. Pulsa Recargar en la tabla de abajo.`} />
                    ) : coverage.unmapped.length === 0 && coverage.invalid.length === 0 && coverage.duplicates.length === 0 ? (
                        <div className="flex items-center gap-3 p-4 rounded-xl bg-[var(--ok-tint)] border border-[var(--ok-border)]">
                            <span className="w-9 h-9 rounded-lg bg-[var(--ok-tint)] flex items-center justify-center flex-shrink-0">
                                <span className="material-symbols-outlined text-[var(--ok-ink)]" style={{ fontSize: 20 }} aria-hidden="true">task_alt</span>
                            </span>
                            <div>
                                <p className="text-xs font-extrabold text-[var(--ok-ink)]">Cobertura completa</p>
                                <p className="text-xs text-[var(--ok-ink)]">Las {coverage.total} alertas activas tienen zonas con CP asignados y la base está limpia</p>
                            </div>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            {coverage.unmapped.length > 0 && (
                                <div>
                                    <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--err-ink)] mb-2">
                                        Alertas sin ningún CP que las reciba ({coverage.unmapped.length})
                                    </p>
                                    <div className="flex flex-col gap-2">
                                        {coverage.unmapped.slice(0, 8).map(({ alert, missing }) => {
                                            const s = sev(alert.severity);
                                            const firstMissing = missing[0] ?? '';
                                            return (
                                                <div key={alert.id} className="flex items-center gap-3 p-3 rounded-xl border border-[var(--err-border)] bg-[var(--err-tint)]">
                                                    <span className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: s.bg }}>
                                                        <span className="material-symbols-outlined" style={{ fontSize: 17, color: s.fg }} aria-hidden="true">{s.icon}</span>
                                                    </span>
                                                    <div className="min-w-0 flex-1">
                                                        <p className="text-xs font-bold text-ink truncate">{alert.event}</p>
                                                        <p className="text-[11px] text-[var(--err-ink)] truncate">Sin CP: {missing.join(', ')}</p>
                                                    </div>
                                                    <button type="button" onClick={() => setPostalModal({
                                                        cp: '',
                                                        zone: firstMissing.charAt(0).toUpperCase() + firstMissing.slice(1),
                                                        prov: '', isNew: true,
                                                    })}
                                                        className={`${BTN} px-3 py-1.5 bg-surface border border-[var(--err-border)] text-[var(--err-ink)] hover:bg-[var(--err-tint)] flex-shrink-0`}>
                                                        <span className="material-symbols-outlined" style={{ fontSize: 14 }} aria-hidden="true">add_location</span>Mapear CP
                                                    </button>
                                                </div>
                                            );
                                        })}
                                        {coverage.unmapped.length > 8 && (
                                            <p className="text-xs text-ink-500 pl-1">…y {coverage.unmapped.length - 8} alertas más sin cobertura</p>
                                        )}
                                    </div>
                                </div>
                            )}
                            {(coverage.invalid.length > 0 || coverage.duplicates.length > 0) && (
                                <div className="grid sm:grid-cols-2 gap-4">
                                    {coverage.invalid.length > 0 && (
                                        <div className="p-3.5 rounded-xl bg-[var(--warn-tint)] border border-[var(--warn-border)] min-w-0">
                                            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--warn-ink)] mb-1.5">CP con formato inválido ({coverage.invalid.length})</p>
                                            <p className="text-xs text-[var(--warn-ink)] font-mono break-all">{coverage.invalid.slice(0, 12).map(p => p.postal_code || '(vacío)').join(' · ')}</p>
                                        </div>
                                    )}
                                    {coverage.duplicates.length > 0 && (
                                        <div className="p-3.5 rounded-xl bg-[var(--warn-tint)] border border-[var(--warn-border)] min-w-0">
                                            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--warn-ink)] mb-1.5">CP duplicados ({coverage.duplicates.length})</p>
                                            <p className="text-xs text-[var(--warn-ink)] font-mono break-all">{coverage.duplicates.slice(0, 12).join(' · ')}</p>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                </Card>

                <Card icon="where_to_vote" title="Zonas AEMET sin ningún CP"
                    sub="Inventario proactivo: zonas que AEMET menciona en alertas activas o archivadas pero que no tienen ningún código postal — el problema existe aunque no haya alerta vigente"
                    pad={false}
                    action={
                        <button type="button" onClick={() => void loadZoneGaps(true)} disabled={gapsLoading} aria-busy={gapsLoading}
                            className={`${BTN} px-3 py-2 bg-surface-3 text-ink-700 hover:bg-surface-2 disabled:opacity-60`}>
                            <span className="material-symbols-outlined" style={{ fontSize: 15 }} aria-hidden="true">refresh</span>
                            {gapsLoading ? 'Analizando…' : 'Reanalizar'}
                        </button>
                    }>
                    {zoneGaps.length > 0 && (
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-4 pb-0">
                            <StatChip label="Zonas sin CP" value={zoneGaps.length} color={ADMIN_HEX.err} />
                            <StatChip label="Con alertas activas" value={zoneGaps.filter(g => g.active > 0).length}
                                color={zoneGaps.some(g => g.active > 0) ? ADMIN_HEX.warn : ADMIN_HEX.ok} />
                            <StatChip label="Alertas analizadas" value={gapActive.length + gapArchived.length} color={ADMIN_HEX.brand} />
                        </div>
                    )}

                    {(gapActive.length + gapArchived.length) > 0 && orphanZoneList.length > 0 && (
                        <div className="mx-4 mt-3 p-3 rounded-xl bg-[var(--warn-tint)] border border-[var(--warn-border)]">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--warn-ink)] mb-1">
                                Zonas en la base que AEMET no menciona ({orphanZoneList.length})
                            </p>
                            <p className="text-xs text-[var(--warn-ink)] font-mono break-all">
                                {orphanZoneList.slice(0, 10).join(' · ')}{orphanZoneList.length > 10 ? ' …' : ''}
                            </p>
                            <p className="text-[11px] text-[var(--warn-ink)] mt-1">
                                Informativo: pueden ser zonas válidas sin alertas recientes en el catálogo analizado; revisa si siguen vigentes.
                            </p>
                        </div>
                    )}

                    {gapsError && (
                        <div role="alert" className="mx-4 mt-4 bg-[var(--err-tint)] border border-[var(--err-border)] rounded-xl px-4 py-3 flex items-center gap-2">
                            <span className="material-symbols-outlined text-[var(--err-ink)]" style={{ fontSize: 17 }} aria-hidden="true">error</span>
                            <p className="text-xs text-[var(--err-ink)] flex-1">No se pudo analizar el catálogo de zonas: {gapsError}</p>
                            <button type="button" onClick={() => void loadZoneGaps(true)} disabled={gapsLoading} aria-busy={gapsLoading}
                                className={`${BTN} px-3 py-1.5 bg-surface border border-line text-ink-700 hover:border-brand/60`}>
                                {gapsLoading ? 'Reintentando…' : 'Reintentar'}
                            </button>
                        </div>
                    )}

                    {gapsLoading && zoneGaps.length === 0 && !gapsError ? (
                        <div className="p-4"><Loading rows={4} text="Analizando alertas activas y archivadas de AEMET…" /></div>
                    ) : postal.length === 0 ? (
                        <div className="p-4">
                            <Empty icon="hourglass_empty" title="Cargando la base de códigos postales…"
                                sub="El inventario de zonas se calculará cuando la base esté descargada" />
                        </div>
                    ) : zoneGaps.length === 0 && !gapsError ? (
                        <div className="p-4">
                            <Empty icon="task_alt" title="Sin brechas de cobertura"
                                sub="Todas las zonas AEMET del catálogo analizado tienen al menos un código postal asignado" />
                        </div>
                    ) : zoneGaps.length === 0 ? (
                        <div className="p-4">
                            <Empty icon="cloud_off" title="Sin datos para analizar"
                                sub="Pulsa Reanalizar para volver a consultar el catálogo de alertas de AEMET" />
                        </div>
                    ) : (
                        <>
                            <div className="p-4 border-b border-line/30">
                                <SearchBox value={gapSearch} onChange={setGapSearch} label="Buscar zonas AEMET sin cobertura" placeholder="Buscar zona AEMET..." />
                            </div>
                            {zoneGapsFiltered.length === 0 ? (
                                <div className="p-4">
                                    <Empty icon="search_off" title="Sin resultados" sub={`Ninguna zona coincide con "${gapSearch}"`} />
                                </div>
                            ) : (
                                <DataTable<ZoneGap>
                                    columns={[
                                        {
                                            key: 'zona', label: 'Zona AEMET', sortValue: g => g.zone,
                                            render: g => (
                                                <div className="min-w-0">
                                                    <p className="font-bold text-ink truncate max-w-[240px]">{g.zone}</p>
                                                    <p className="text-[11px] font-bold text-[var(--err-ink)]">0 códigos postales</p>
                                                </div>
                                            ),
                                        },
                                        {
                                            key: 'activas', label: 'Activas', sortValue: g => g.active,
                                            render: g => g.active > 0 ? (
                                                <span className="inline-flex items-center gap-1 text-[11px] font-extrabold px-2 py-1 rounded-full"
                                                    style={{ background: sev(g.severity).bg, color: sev(g.severity).fg }}>
                                                    <span className="material-symbols-outlined" style={{ fontSize: 13 }} aria-hidden="true">{sev(g.severity).icon}</span>
                                                    {g.active}
                                                </span>
                                            ) : (
                                                <span className="text-[11px] font-bold bg-surface-2 text-ink-500 px-2 py-1 rounded-full">0</span>
                                            ),
                                        },
                                        {
                                            key: 'vigencia', label: 'Alerta activa', className: 'hidden lg:table-cell',
                                            sortValue: g => g.expires || '',
                                            render: g => g.event ? (
                                                <div className="min-w-0 max-w-[260px]">
                                                    <p className="text-xs font-bold text-ink truncate">{g.event}</p>
                                                    {g.expires && (
                                                        <p className={`text-[11px] ${expiresSoon(g.expires) ? 'font-bold text-[var(--err-ink)]' : 'text-ink-500'}`}>
                                                            Expira {fmtDT(g.expires)}{expiresSoon(g.expires) ? <span aria-hidden="true"> ⚡</span> : null}
                                                        </p>
                                                    )}
                                                </div>
                                            ) : <span className="text-xs text-ink-500">Sin alertas activas</span>,
                                        },
                                        {
                                            key: 'ultima', label: 'Última actividad', className: 'hidden md:table-cell',
                                            sortValue: g => g.lastSeen || '',
                                            render: g => <span className="text-xs text-ink-500">{fmtD(g.lastSeen)}</span>,
                                        },
                                        {
                                            key: 'acciones', label: 'Acciones', className: 'text-right',
                                            render: g => (
                                                <div className="flex items-center justify-end gap-2">
                                                    {g.active > 0 && (
                                                        <button type="button" onClick={e => { e.stopPropagation(); openAlertsForZone(g.zone); }}
                                                            title="Ver las alertas activas de esta zona" aria-label={`Ver alertas activas de ${g.zone}`}
                                                            className={`${BTN} px-3 py-1.5 bg-surface border border-line text-ink-700 hover:border-brand/60 hover:text-brand-ink`}>
                                                            <span className="material-symbols-outlined" style={{ fontSize: 14 }} aria-hidden="true">warning</span>
                                                            <span className="hidden sm:inline">Ver alertas</span>
                                                        </button>
                                                    )}
                                                    <button type="button" onClick={e => { e.stopPropagation(); setPostalModal({ cp: '', zone: g.zone, prov: '', isNew: true }); }}
                                                        title="Dar de alta un CP para esta zona" aria-label={`Mapear un código postal a ${g.zone}`}
                                                        className={`${BTN} px-3 py-1.5 bg-brand text-white hover:brightness-110`}>
                                                        <span className="material-symbols-outlined" style={{ fontSize: 14 }} aria-hidden="true">add_location</span>
                                                        <span className="hidden sm:inline">Mapear CP</span>
                                                    </button>
                                                </div>
                                            ),
                                        },
                                    ]}
                                    rows={zoneGapsFiltered}
                                    rowKey={g => g.key}
                                    pageSize={25}
                                    emptyIcon="search_off"
                                    emptyTitle="Sin resultados"
                                    emptySub={`Ninguna zona coincide con "${gapSearch}"`}
                                    footer={(shown, total) => `${shown} en esta página · ${total} zona(s) sin CP · catálogo: ${gapActive.length + gapArchived.length} alertas`}
                                />
                            )}
                        </>
                    )}
                </Card>

                <Card icon="markunread_mailbox" title="Mapeo Código Postal → Zona AEMET" sub="Determina qué zona meteorológica recibe cada usuario" pad={false}
                    action={
                        <div className="flex gap-2">
                            <button type="button" onClick={() => loadPostalCodes(true)} disabled={postalProgress.loading} aria-busy={postalProgress.loading}
                                className={`${BTN} px-3 py-2 bg-surface-3 text-ink-700 hover:bg-surface-2`}>
                                <span className="material-symbols-outlined" style={{ fontSize: 15 }} aria-hidden="true">refresh</span>Recargar
                            </button>
                            <button type="button" onClick={() => setPostalModal({ cp: '', zone: '', prov: '', isNew: true })}
                                className={`${BTN} px-3.5 py-2 bg-brand text-white shadow hover:brightness-110`}>
                                <span className="material-symbols-outlined" style={{ fontSize: 15 }} aria-hidden="true">add</span>Nuevo
                            </button>
                        </div>
                    }>
                    <div className="p-4 border-b border-line/30">
                        <SearchBox value={postalSearch} onChange={setPostalSearch} label="Buscar códigos postales" placeholder="Buscar código postal, zona o provincia..." />
                    </div>

                    {postal.length === 0 && !postalProgress.loading ? (
                        <Empty icon="inbox" title="No hay códigos cargados" sub="Pulsa Recargar para descargar la base" />
                    ) : postalFiltered.length === 0 ? (
                        <Empty icon="search_off" title="Sin resultados" sub={`No hay códigos que coincidan con "${postalSearch}"`} />
                    ) : (
                        <DataTable
                            columns={[
                                {
                                    key: 'cp', label: 'Código Postal', sortValue: p => p.postal_code,
                                    render: p => <span className="font-mono font-extrabold text-ink">{p.postal_code}</span>,
                                },
                                {
                                    key: 'zona', label: 'Zona AEMET', sortValue: p => p.aemet_zone_name,
                                    render: p => <span className="text-ink-700">{p.aemet_zone_name}</span>,
                                },
                                {
                                    key: 'prov', label: 'Provincia', className: 'hidden sm:table-cell', sortValue: p => p.province || '',
                                    render: p => <span className="text-ink-500">{p.province}</span>,
                                },
                                {
                                    key: 'acciones', label: 'Acciones', className: 'text-right',
                                    render: p => (
                                        <span className="inline-flex gap-1.5 justify-end">
                                            <button type="button" onClick={() => setPostalModal({ cp: p.postal_code, zone: p.aemet_zone_name, prov: p.province, isNew: false })}
                                                aria-label={`Editar código postal ${p.postal_code}`}
                                                className={`${BTN} px-2.5 py-1.5 bg-surface-3 hover:bg-surface-2 text-ink-700`}>
                                                <span className="material-symbols-outlined" style={{ fontSize: 14 }} aria-hidden="true">edit</span>
                                            </button>
                                            <button type="button" onClick={() => deletePostal(p.postal_code)}
                                                aria-label={`Eliminar código postal ${p.postal_code}`}
                                                className={`${BTN} px-2.5 py-1.5 bg-[var(--err-tint)] hover:brightness-95 dark:hover:brightness-125 text-[var(--err-ink)]`}>
                                                <span className="material-symbols-outlined" style={{ fontSize: 14 }} aria-hidden="true">delete</span>
                                            </button>
                                        </span>
                                    ),
                                },
                            ]}
                            rows={postalFiltered}
                            rowKey={p => p.postal_code}
                            pageSize={25}
                            footer={(shown, total) => `${shown} en esta página · ${total} de ${postal.length} códigos postales`}
                            emptyIcon="search_off"
                            emptyTitle="Sin resultados"
                            emptySub={`No hay códigos que coincidan con "${postalSearch}"`}
                        />
                    )}
                </Card>
            </div>
        );
};
