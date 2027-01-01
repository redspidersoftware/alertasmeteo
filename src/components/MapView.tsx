import { useEffect, useMemo, useState } from 'react';
import { MapContainer, TileLayer, Polygon, Popup, Marker, useMap, useMapEvents } from 'react-leaflet';
import type { LeafletMouseEvent } from 'leaflet';
import type { LatLngTuple } from 'leaflet';
import { divIcon } from 'leaflet';
import type { WeatherAlert, CapArea } from '../types';
import { AlertCard } from './AlertCard';
import { MapControls } from './MapControls';
import { severityHex, severityKey, severityLabel, severityRank } from '../theme/severity';
import { getAlertTiming, useSharedNow } from '../hooks/useAlertDynamics';
import { collectPrefetchTileUrls, prefetchTileUrls } from '../utils/tilePrefetch';
import 'leaflet/dist/leaflet.css';
import { logger } from '../utils/logger';

interface MapViewProps {
    alerts: WeatherAlert[];
    darkMode?: boolean;
    onSelectAlert?: (alert: WeatherAlert) => void;
}

const severityOrder = {
    'green': 1,
    'yellow': 2,
    'orange': 3,
    'red': 4,
    'unknown': 0
};

// Fuentes de tiles SIN API key.
// Nota: CARTO (basemaps.cartocdn.com) exige ahora API key y sirve tiles de
// error ("API KEY REQUIRED"), por eso se usa OSM (claro) y Esri Gray Canvas (oscuro).
const TILE_SOURCES = {
    light: {
        url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    },
    dark: {
        url: 'https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
        attribution: 'Tiles &copy; <a href="https://www.esri.com/">Esri</a> &mdash; Esri, HERE, Garmin, FAO, NOAA, USGS, OpenStreetMap contributors, GIS User Community',
    },
} as const;

const parseSingleRing = (ringStr: string): LatLngTuple[] => {
    if (typeof ringStr !== 'string' || !ringStr.trim()) return [];
    const coords = ringStr.trim().split(' ');
    if (coords.length < 3) return [];
    const points = coords.map(coord => {
        const parts = coord.split(',');
        if (parts.length < 2) return null;
        const lat = Number(parts[0]);
        const lon = Number(parts[1]);
        if (isNaN(lat) || isNaN(lon)) return null;
        return [lat, lon] as LatLngTuple;
    }).filter((p): p is LatLngTuple => p !== null && (p[0] !== 0 || p[1] !== 0));
    return points.length >= 3 ? points : [];
};

const parsePolygon = (polygonInput: string | string[]): LatLngTuple[] => {
    try {
        if (!polygonInput) return [];

        // AEMET CAP may return an array of rings — parse each and return the first valid one
        if (Array.isArray(polygonInput)) {
            for (const ring of polygonInput) {
                const points = parseSingleRing(ring);
                if (points.length >= 3) return points;
            }
            return [];
        }

        return parseSingleRing(polygonInput);
    } catch (e) {
        logger.warn("Failed to parse polygon:", polygonInput, e);
        return [];
    }
};

/* ── Marcadores: centroides de los polígonos, con clusters por zoom ── */

interface AlertPoint {
    lat: number;
    lng: number;
    alert: WeatherAlert;
}

const centroidOf = (positions: LatLngTuple[]): { lat: number; lng: number } => {
    let lat = 0;
    let lng = 0;
    positions.forEach(([y, x]) => {
        lat += y;
        lng += x;
    });
    return { lat: lat / positions.length, lng: lng / positions.length };
};

const collectPoints = (alerts: WeatherAlert[]): AlertPoint[] => {
    const points: AlertPoint[] = [];
    alerts.forEach((alert) => {
        try {
            const rawInfo = alert.raw;
            if (!rawInfo?.area) return;
            const areas = Array.isArray(rawInfo.area) ? rawInfo.area : [rawInfo.area];
            for (const area of areas as CapArea[]) {
                if (!area.polygon) continue;
                const positions = parsePolygon(area.polygon);
                if (positions.length < 3) continue;
                points.push({ ...centroidOf(positions), alert });
                break; // un punto por alerta: basta con el primer polígono válido
            }
        } catch {
            /* polígono inválido: sin marcador */
        }
    });
    return points;
};

const severityVar = (severity?: string) => `var(--sev-${severityKey(severity)})`;

const TILE_MAX_ZOOM = 18;
const PREFETCH_DEBOUNCE_MS = 250;

/**
 * Precarga en segundo plano los tiles del anillo alrededor del viewport y los
 * del siguiente zoom alrededor del centro, con debounce e idle callback para
 * no competir con la carga de los tiles visibles.
 */
const TilePrefetcher = ({ url }: { url: string }) => {
    const map = useMap();

    useEffect(() => {
        let timer: number | null = null;
        let idleHandle: number | null = null;
        let timeoutHandle: number | null = null;

        const run = () => {
            const bounds = map.getBounds();
            const urls = collectPrefetchTileUrls(
                url,
                {
                    west: bounds.getWest(),
                    south: bounds.getSouth(),
                    east: bounds.getEast(),
                    north: bounds.getNorth(),
                },
                Math.round(map.getZoom()),
                { maxZoom: TILE_MAX_ZOOM, ring: 1, nextZoom: true, centerRadius: 1 },
            );
            prefetchTileUrls(urls);
        };

        const schedule = () => {
            if (timer !== null) window.clearTimeout(timer);
            timer = window.setTimeout(() => {
                if (typeof window.requestIdleCallback === 'function') {
                    idleHandle = window.requestIdleCallback(() => run(), { timeout: 1500 });
                } else {
                    timeoutHandle = window.setTimeout(run, 200);
                }
            }, PREFETCH_DEBOUNCE_MS);
        };

        schedule();
        map.on('moveend zoomend', schedule);
        return () => {
            map.off('moveend zoomend', schedule);
            if (timer !== null) window.clearTimeout(timer);
            if (idleHandle !== null) window.cancelIdleCallback(idleHandle);
            if (timeoutHandle !== null) window.clearTimeout(timeoutHandle);
        };
    }, [map, url]);

    return null;
};

/** Punto con halo del color de severidad; pulsa si alguna alerta es urgente. */
const pinIcon = (severity: string, pulse: boolean) =>
    divIcon({
        className: '',
        html: `<div class="meteo-pin" style="--pin:${severityVar(severity)}">${pulse ? '<span class="meteo-pin-pulse"></span>' : ''}</div>`,
        iconSize: [18, 18],
        iconAnchor: [9, 9],
    });

/** Cluster con el nº de alertas agrupadas y el color de la severidad máxima. */
const clusterIcon = (severity: string, count: number) =>
    divIcon({
        className: '',
        html: `<div class="meteo-cluster" style="--pin:${severityVar(severity)}">${count}</div>`,
        iconSize: [30, 30],
        iconAnchor: [15, 15],
    });

const topSeverityOf = (alerts: WeatherAlert[]): string =>
    [...alerts]
        .sort((a, b) => severityRank(b.severity) - severityRank(a.severity))[0]?.severity ??
    'unknown';

interface AlertMarkersProps {
    points: AlertPoint[];
    onSelectAlert?: ((alert: WeatherAlert) => void) | undefined;
}

/**
 * Marcadores agrupados en celdas cuyo tamaño se reduce a la mitad por
 * nivel de zoom: mucha densidad → clusters con recuento; al acercarse,
 * pines individuales (con anillo pulsante en alertas urgentes).
 */
const AlertMarkers = ({ points, onSelectAlert }: AlertMarkersProps) => {
    const map = useMap();
    const now = useSharedNow();
    const [zoom, setZoom] = useState(() => map.getZoom());
    useMapEvents({
        zoomend: () => setZoom(map.getZoom()),
    });

    const cell = 0.6 * Math.pow(2, 5 - zoom);

    const clusters = useMemo(() => {
        const buckets = new Map<string, { lat: number; lng: number; items: AlertPoint[] }>();
        points.forEach((p) => {
            const key = `${Math.floor(p.lat / cell)}:${Math.floor(p.lng / cell)}`;
            const bucket = buckets.get(key);
            if (bucket) bucket.items.push(p);
            else buckets.set(key, { lat: p.lat, lng: p.lng, items: [p] });
        });
        return [...buckets.values()].map((b) => {
            const lat = b.items.reduce((sum, p) => sum + p.lat, 0) / b.items.length;
            const lng = b.items.reduce((sum, p) => sum + p.lng, 0) / b.items.length;
            return { lat, lng, items: b.items };
        });
    }, [points, cell]);

    return clusters.map((cluster, i) => {
        const isCluster = cluster.items.length > 1;
        const groupAlerts = cluster.items.map((p) => p.alert);
        const first = groupAlerts[0];
        if (!first) return null;
        const severity = topSeverityOf(groupAlerts);
        const urgent =
            !isCluster &&
            getAlertTiming(first.sent, first.expires, now).urgent;

        const icon = isCluster
            ? clusterIcon(severity, cluster.items.length)
            : pinIcon(severity, urgent);

        const label = isCluster
            ? `${cluster.items.length} alertas en esta zona`
            : `${first.headline || first.event}${first.area ? ` · ${first.area}` : ''}`;

        return (
            <Marker
                key={`${cluster.lat.toFixed(3)}-${cluster.lng.toFixed(3)}-${i}`}
                position={[cluster.lat, cluster.lng]}
                icon={icon}
                title={label}
                alt={label}
                eventHandlers={{
                    click: () => {
                        if (isCluster) {
                            map.flyTo([cluster.lat, cluster.lng], Math.min(zoom + 2, 12), {
                                duration: 0.5,
                            });
                        } else {
                            onSelectAlert?.(first);
                        }
                    },
                }}
            />
        );
    });
};

/** Popup coherente con el design system (chip de severidad + CTA de detalle). */
const StyledPopup = ({ alert, onSelectAlert }: { alert: WeatherAlert; onSelectAlert?: ((a: WeatherAlert) => void) | undefined }) => {
    const sev = severityKey(alert.severity);
    return (
        <div className="min-w-[220px] max-w-[280px] space-y-2">
            <span
                className="inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold tracking-wider"
                style={{
                    backgroundColor: `var(--sev-${sev}-tint)`,
                    color: `var(--sev-${sev}-ink)`,
                }}
            >
                {severityLabel(alert.severity)}
            </span>
            <p className="text-[13px] font-extrabold leading-snug" style={{ color: 'var(--text)' }}>
                {alert.headline}
            </p>
            {alert.area && (
                <p className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                    {alert.area}
                </p>
            )}
            {alert.description && (
                <p className="text-[11px] leading-relaxed line-clamp-3" style={{ color: 'var(--text-muted)' }}>
                    {alert.description}
                </p>
            )}
            <button
                type="button"
                onClick={() => onSelectAlert?.(alert)}
                className="w-full py-1.5 rounded-lg text-[11px] font-bold text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
                style={{ backgroundColor: 'var(--brand)' }}
                onMouseOver={(e) => (e.currentTarget.style.backgroundColor = 'var(--brand-soft)')}
                onMouseOut={(e) => (e.currentTarget.style.backgroundColor = 'var(--brand)')}
            >
                Ver detalles de la alerta
            </button>
        </div>
    );
};

export const MapView = ({ alerts, darkMode = false, onSelectAlert }: MapViewProps) => {
    const [hoveredAlert, setHoveredAlert] = useState<WeatherAlert | null>(null);
    const [mousePos, setMousePos] = useState({ x: 0, y: 0 });

    // Filter alerts that have polygon data and then sort them
    const mapAlerts = (alerts ?? [])
        .filter(alert => {
            try {
                const rawInfo = alert.raw;
                if (!rawInfo || !rawInfo.area) return false;
                const areas = Array.isArray(rawInfo.area) ? rawInfo.area : [rawInfo.area];
                return areas.some(a => !!a.polygon);
            } catch {
                return false;
            }
        })
        .sort((a, b) => {
            const orderA = severityOrder[a.severity] || 0;
            const orderB = severityOrder[b.severity] || 0;
            return orderA - orderB; // Draw low priority first, high priority last (on top)
        });

    // Puntos (centroides) para los marcadores y sus clusters
    const points = useMemo(() => collectPoints(mapAlerts), [mapAlerts]);

    const handleMouseOver = (e: LeafletMouseEvent, alert: WeatherAlert) => {
        setHoveredAlert(alert);
        setMousePos({ x: e.originalEvent.clientX, y: e.originalEvent.clientY });
    };

    const handleMouseOut = () => {
        setHoveredAlert(null);
    };

    const handleMouseMove = (e: LeafletMouseEvent) => {
        setMousePos({ x: e.originalEvent.clientX, y: e.originalEvent.clientY });
    };

    return (
        <div role="region" aria-label="Mapa interactivo de alertas meteorológicas" className="h-full w-full relative z-0">
            <MapContainer
                center={[40.0, -3.5]}
                zoom={5}
                style={{ height: '100%', width: '100%' }}
                scrollWheelZoom={true}
                zoomControl={false}
            >
                {/* OSM (claro) / Esri Dark Gray Canvas (oscuro) — sin API key */}
                <TilePrefetcher url={TILE_SOURCES[darkMode ? 'dark' : 'light'].url} />
                <TileLayer
                    key={darkMode ? 'dark' : 'light'}
                    attribution={TILE_SOURCES[darkMode ? 'dark' : 'light'].attribution}
                    url={TILE_SOURCES[darkMode ? 'dark' : 'light'].url}
                    maxZoom={TILE_MAX_ZOOM}
                />

                <MapControls />

                <AlertMarkers points={points} onSelectAlert={onSelectAlert} />

                {mapAlerts.map(alert => {
                    const rawInfo = alert.raw;
                    const areas = (Array.isArray(rawInfo.area) ? rawInfo.area : [rawInfo.area]) as CapArea[];
                    const color = severityHex(alert.severity);

                    return areas.map((area, idx) => {
                        if (!area.polygon) return null;
                        const positions = parsePolygon(area.polygon);
                        if (positions.length < 3) return null;

                        return (
                            <Polygon
                                key={`${alert.id}-${idx}`}
                                positions={positions}
                                pathOptions={{
                                    color: color,
                                    fillColor: color,
                                    fillOpacity: 0.6, // Increased opacity slightly for better visibility
                                    weight: 2
                                }}
                                eventHandlers={{
                                    mouseover: (e) => handleMouseOver(e, alert),
                                    mouseout: handleMouseOut,
                                    mousemove: handleMouseMove,
                                    click: () => {
                                        if (onSelectAlert) {
                                            onSelectAlert(alert);
                                        }
                                    }
                                }}
                            >
                                <Popup>
                                    <StyledPopup alert={alert} onSelectAlert={onSelectAlert} />
                                </Popup>
                            </Polygon>
                        );
                    });
                })}
            </MapContainer>

            {hoveredAlert && (
                <div
                    aria-hidden="true"
                    className="fixed pointer-events-none z-[9999]"
                    style={{
                        left: mousePos.x + 20,
                        top: mousePos.y + 20,
                        transform: mousePos.x + 320 > window.innerWidth ? 'translateX(-100%) translateX(-40px)' : 'none'
                    }}
                >
                    <AlertCard alert={hoveredAlert} isTooltip={true} />
                </div>
            )}
        </div>
    );
};
