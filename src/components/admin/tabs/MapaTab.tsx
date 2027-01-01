import { AdminMap } from '../../AdminMap';
import { ADMIN_HEX } from '../../../theme/admin';
import { BTN, StatChip } from '../AdminUi';
import { useAdmin } from '../AdminContext';

export const MapaTab = () => {
    const { mapAlerts, mapLoading, mapError, postal, postalProgress, setPostalModal, loadMapData, mapPoints } = useAdmin();
    return (
            <div className="space-y-5">
                {mapError && (
                    <div role="alert" className="bg-[var(--err-tint)] border border-[var(--err-border)] rounded-xl px-4 py-3 flex items-center gap-2">
                        <span className="material-symbols-outlined text-[var(--err-ink)]" style={{ fontSize: 17 }} aria-hidden="true">error</span>
                        <p className="text-xs text-[var(--err-ink)] flex-1">
                            No se pudieron cargar los datos del mapa (se muestran los últimos datos disponibles): {mapError}
                        </p>
                        <button type="button" onClick={() => loadMapData(true)} disabled={mapLoading} aria-busy={mapLoading}
                            className={`${BTN} px-3 py-1.5 bg-surface border border-line text-ink-700 hover:border-brand/60`}>
                            {mapLoading ? 'Reintentando…' : 'Reintentar'}
                        </button>
                    </div>
                )}
                <div className="grid grid-cols-3 gap-3">
                    <StatChip label="CP con alertas" value={mapPoints.length} color={ADMIN_HEX.brand} />
                    <StatChip label="Alertas activas" value={mapAlerts.length} color={ADMIN_HEX.err} />
                    <StatChip label="Total CP mapeados" value={postal.length} color={ADMIN_HEX.neutral} />
                </div>
                <AdminMap
                    points={mapPoints}
                    loading={mapLoading || postalProgress.loading}
                    onEditCp={cp => {
                        const p = postal.find(x => x.postal_code === cp);
                        setPostalModal(p
                            ? { cp: p.postal_code, zone: p.aemet_zone_name, prov: p.province, isNew: false }
                            : { cp, zone: '', prov: '', isNew: false });
                    }}
                    onNewCp={() => setPostalModal({ cp: '', zone: '', prov: '', isNew: true })}
                />
            </div>
        );
};
