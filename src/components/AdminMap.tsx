import { useEffect, useMemo, useState } from 'react';
import L from 'leaflet';
import { MapContainer, TileLayer, Marker, Tooltip, useMap } from 'react-leaflet';
import type { LatLngExpression, LatLngTuple } from 'leaflet';
import { geocodePostalCodes } from '../services/cpGeocode';
import type { CpCoords } from '../services/cpGeocode';
import { MapControls } from './MapControls';
import { AEMET_SEV, AEMET_SEV_FALLBACK, AEMET_SEV_ORDER } from '../theme/admin';
import { fmtDT, expiresSoon } from '../utils/date';
import 'leaflet/dist/leaflet.css';

/* ══════════════ TIPOS ══════════════ */

export interface MapAlert {
    id: string;
    aemet_id?: string;
    event: string;
    severity: string;
    area_desc?: string;
    headline?: string;
    effective?: string;
    expires?: string;
}

export interface MapPoint {
    postalCode: string;
    zone: string;
    province: string;
    alerts: MapAlert[];
}

interface AdminMapProps {
    points: MapPoint[];
    loading?: boolean;
    onEditCp?: (postalCode: string) => void;
    onNewCp?: () => void;
}

/* ══════════════ ESTILOS ══════════════ */

// Paleta AEMET: fuente única en src/theme/admin.ts (hex, necesarios para
// los divIcon de Leaflet que se generan como cadena HTML).
const sevMeta = (s: string) => AEMET_SEV[s] || AEMET_SEV_FALLBACK;

const maxSeverity = (alerts: MapAlert[]): string =>
    AEMET_SEV_ORDER.find(s => alerts.some(a => a.severity === s)) || 'Minor';

/* ══════════════ HELPERS ══════════════ */

const cpIcon = (color: string, active: boolean): L.DivIcon => L.divIcon({
    className: '',
    html: `<div style="
        width:18px;height:18px;border-radius:50%;
        background:${color};border:2.5px solid #fff;
        box-shadow:0 1px 5px rgba(0,0,0,.45);
        ${active ? 'outline:3px solid rgba(0,63,135,.55);outline-offset:2px;' : ''}
        transition:transform .12s ease;transform:${active ? 'scale(1.25)' : 'scale(1)'};">
    </div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
});

/* ══════════════ FIT BOUNDS ══════════════ */

const FitBounds = ({ positions }: { positions: LatLngTuple[] }) => {
    const map = useMap();
    useEffect(() => {
        if (positions.length === 0) return;
        if (positions.length === 1) { map.setView(positions[0] as unknown as LatLngExpression, 11); return; }
        map.fitBounds(L.latLngBounds(positions), { padding: [50, 50], maxZoom: 11 });
    }, [map, positions]);
    return null;
};

/* ══════════════ COMPONENTE ══════════════ */

export const AdminMap = ({ points, loading, onEditCp, onNewCp }: AdminMapProps) => {
    const [coords, setCoords] = useState<Record<string, CpCoords>>({});
    const [geo, setGeo] = useState({ done: 0, total: 0, loading: false });
    const [selectedCp, setSelectedCp] = useState<string | null>(null);

    const withCoords = useMemo(() => points.filter(p => coords[p.postalCode]), [points, coords]);

    const positions = useMemo<LatLngTuple[]>(
        () => withCoords.flatMap(p => {
            const c = coords[p.postalCode];
            return c ? [[c.lat, c.lng] as LatLngTuple] : [];
        }),
        [withCoords, coords],
    );

    const markerIcons = useMemo(() => {
        const map: Record<string, L.DivIcon> = {};
        for (const s of AEMET_SEV_ORDER) {
            const c = sevMeta(s).hex;
            map[`${c}-false`] = cpIcon(c, false);
            map[`${c}-true`] = cpIcon(c, true);
        }
        return map;
    }, []);

    useEffect(() => {
        const cps = points.map(p => p.postalCode);
        if (cps.length === 0) return undefined;
        const ctrl = new AbortController();
        let alive = true;
        const start = async () => {
            await Promise.resolve();
            if (!alive) return;
            setGeo({ done: 0, total: cps.length, loading: true });
            const res = await geocodePostalCodes(
                cps,
                (done, total) => { if (alive) setGeo({ done, total, loading: done < total }); },
                ctrl.signal,
            );
            if (alive) setCoords(res);
        };
        void start();
        return () => { alive = false; ctrl.abort(); };
    }, [points]);

    const selected = useMemo(
        () => withCoords.find(p => p.postalCode === selectedCp) || null,
        [withCoords, selectedCp],
    );

    const totalAlerts = useMemo(() => points.reduce((n, p) => n + p.alerts.length, 0), [points]);

    if (loading) {
        return (
            <section className="bg-surface rounded-2xl border border-line/30 shadow-sm overflow-hidden">
                <div className="py-16 text-center">
                    <div aria-hidden="true" className="w-7 h-7 border-2 border-brand/25 border-t-brand rounded-full animate-spin mx-auto mb-3" />
                    <p className="text-xs font-semibold text-ink-500">Cargando alertas activas y códigos postales...</p>
                </div>
            </section>
        );
    }

    if (points.length === 0) {
        return (
            <section className="bg-surface rounded-2xl border border-line/30 shadow-sm overflow-hidden">
                <div className="py-16 text-center">
                    <div className="w-14 h-14 rounded-2xl bg-surface-3 flex items-center justify-center mx-auto mb-3">
                        <span className="material-symbols-outlined text-ink-500" style={{ fontSize: 28 }} aria-hidden="true">map</span>
                    </div>
                    <p className="text-sm font-bold text-ink-700">Sin alertas activas</p>
                    <p className="text-xs text-ink-500 mt-1">Ningún código postal tiene alertas meteorológicas activas ahora mismo</p>
                </div>
            </section>
        );
    }

    return (
        <section className="bg-surface rounded-2xl border border-line/30 shadow-sm overflow-hidden">
            <header className="px-5 py-4 border-b border-line/30 flex items-center gap-3 flex-wrap">
                <div className="w-9 h-9 rounded-lg bg-brand/15 flex items-center justify-center flex-shrink-0">
                    <span className="material-symbols-outlined text-brand-ink" style={{ fontSize: 20 }} aria-hidden="true">map</span>
                </div>
                <div className="flex-1 min-w-0">
                    <h2 className="font-extrabold text-sm text-ink leading-tight">Mapa de alertas por código postal</h2>
                    <p className="text-xs text-ink-500 leading-tight mt-0.5">
                        {withCoords.length} de {points.length} CP localizados · {totalAlerts} alertas activas · pulsa un punto para ver sus alertas
                    </p>
                </div>
                <div className="flex items-center gap-3 flex-wrap">
                    {AEMET_SEV_ORDER.map(s => (
                        <span key={s} className="flex items-center gap-1.5 text-[11px] font-bold text-ink-700">
                            <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full" style={{ background: sevMeta(s).hex }} />
                            {sevMeta(s).label}
                        </span>
                    ))}
                    {onNewCp && (
                        <button type="button" onClick={onNewCp}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-brand text-white text-xs font-bold shadow hover:brightness-110 transition-all active:scale-[.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2">
                            <span className="material-symbols-outlined" style={{ fontSize: 14 }} aria-hidden="true">add</span>Nuevo CP
                        </button>
                    )}
                </div>
            </header>

            <div className="grid lg:grid-cols-[1fr_340px]">
                {/* Mapa */}
                <div role="region" aria-label="Mapa interactivo de alertas por código postal" className="relative h-[62vh] min-h-[400px] z-0">
                    <MapContainer
                        center={[40.2, -3.7]}
                        zoom={6}
                        style={{ height: '100%', width: '100%' }}
                        scrollWheelZoom
                        zoomControl={false}
                    >
                        <TileLayer
                            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                        />
                        <MapControls />
                        <FitBounds positions={positions} />
                        {withCoords.map(p => {
                            const c = coords[p.postalCode];
                            if (!c) return null;
                            const color = sevMeta(maxSeverity(p.alerts)).hex;
                            const active = selectedCp === p.postalCode;
                            return (
                                <Marker
                                    key={p.postalCode}
                                    position={[c.lat, c.lng]}
                                    icon={markerIcons[`${color}-${active}`] || markerIcons[`${color}-false`]}
                                    title={`${p.postalCode} · ${p.zone} · ${p.alerts.length} alerta${p.alerts.length > 1 ? 's' : ''}`}
                                    alt={`${p.postalCode} · ${p.zone} · ${p.alerts.length} alerta${p.alerts.length > 1 ? 's' : ''}`}
                                    eventHandlers={{ click: () => setSelectedCp(p.postalCode) }}
                                >
                                    <Tooltip direction="top" offset={[0, -10]} opacity={1}>
                                        <span className="text-xs font-bold">{p.postalCode}</span>
                                        {' · '}
                                        <span>{p.alerts.length} alerta{p.alerts.length > 1 ? 's' : ''}</span>
                                    </Tooltip>
                                </Marker>
                            );
                        })}
                    </MapContainer>

                    {geo.loading && (
                        <div role="status" aria-live="polite" className="absolute top-3 left-1/2 -translate-x-1/2 z-[1000] bg-surface rounded-full shadow-lg border border-line/40 px-4 py-2 flex items-center gap-2.5">
                            <span aria-hidden="true" className="w-4 h-4 border-2 border-brand/25 border-t-brand rounded-full animate-spin" />
                            <p className="text-xs font-bold text-ink-700">Geocodificando CP {geo.done}/{geo.total}…</p>
                        </div>
                    )}
                </div>

                {/* Panel lateral */}
                <aside className="border-t lg:border-t-0 lg:border-l border-line/30 bg-canvas flex flex-col max-h-[62vh] min-h-[400px]">
                    {!selected ? (
                        <div className="flex-1 flex items-center justify-center p-6 text-center">
                            <div>
                                <div className="w-14 h-14 rounded-2xl bg-surface border border-line/40 flex items-center justify-center mx-auto mb-3">
                                    <span className="material-symbols-outlined text-ink-500" style={{ fontSize: 26 }} aria-hidden="true">pin_drop</span>
                                </div>
                                <p className="text-sm font-bold text-ink-700">Selecciona un punto</p>
                                <p className="text-xs text-ink-500 mt-1">Haz clic en un código postal del mapa para ver sus alertas activas</p>
                            </div>
                        </div>
                    ) : (
                        <div className="flex-1 overflow-y-auto">
                            <div className="px-4 py-3.5 bg-surface border-b border-line/30 flex items-start justify-between gap-2 sticky top-0 z-10">
                                <div className="min-w-0">
                                    <div className="flex items-center gap-2">
                                        <p className="text-base font-extrabold text-ink font-mono">{selected.postalCode}</p>
                                        <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-brand/15 text-brand-ink">
                                            {selected.alerts.length} alerta{selected.alerts.length > 1 ? 's' : ''}
                                        </span>
                                    </div>
                                    <p className="text-xs text-ink-500 truncate">{selected.zone}{selected.province ? ` · ${selected.province}` : ''}</p>
                                </div>
                                <div className="flex items-center gap-1.5 flex-shrink-0">
                                    {onEditCp && (
                                        <button type="button" onClick={() => onEditCp(selected.postalCode)} aria-label={`Editar el código postal ${selected.postalCode}`} title="Editar este código postal"
                                            className="text-brand-ink hover:text-white hover:bg-brand rounded-lg p-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                                            <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">edit</span>
                                        </button>
                                    )}
                                    <button type="button" onClick={() => setSelectedCp(null)} aria-label="Cerrar detalle del código postal" title="Cerrar"
                                        className="text-ink-500 hover:text-ink hover:bg-surface-3 rounded-lg p-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                                        <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">close</span>
                                    </button>
                                </div>
                            </div>
                            <div className="p-3 space-y-2">
                                {selected.alerts.map(a => {
                                    const s = sevMeta(a.severity);
                                    return (
                                        <div key={a.id} className="bg-surface rounded-xl border border-line/30 shadow-sm p-3.5">
                                            <div className="flex items-start gap-2.5">
                                                <span className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: s.bg }}>
                                                    <span className="material-symbols-outlined" style={{ fontSize: 17, color: s.fg }} aria-hidden="true">{s.icon}</span>
                                                </span>
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        <p className="text-xs font-bold text-ink leading-tight">{a.event}</p>
                                                        <span className="text-xs font-extrabold px-1.5 py-0.5 rounded-full" style={{ background: s.bg, color: s.fg }}>{s.label}</span>
                                                    </div>
                                                    {a.headline && <p className="text-xs text-ink-700 mt-1 leading-snug line-clamp-2">{a.headline}</p>}
                                                    <p className={`text-[11px] font-bold mt-1.5 ${expiresSoon(a.expires) ? 'text-[var(--warn-ink)]' : 'text-ink-500'}`}>
                                                        {expiresSoon(a.expires) ? <span aria-hidden="true">⚡ </span> : null}Expira {fmtDT(a.expires)}
                                                    </p>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </aside>
            </div>
        </section>
    );
};
