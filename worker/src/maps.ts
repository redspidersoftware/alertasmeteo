/* ── Mapas de alertas y previsiones AEMET ───────────────────────────────
   Coordenadas aproximadas por región, codificacion de polilinea de Google,
   URL del mapa activo y descarga de prevision con reintentos.
   Extraido de src/index.ts. Ver ROADMAP «Mantenimiento y estructura».
   */

import { createClient } from '@supabase/supabase-js';
import type { Env } from './env';
import type { AlertRow, AemetMetaResponse } from './types';
import { errMsg } from './errors';

// --- Helper for Google Polyline Encoding to save URL space ---
function encodePolyline(points: [number, number][]): string {
    let result = '';
    let lastLat = 0, lastLon = 0;
    for (const point of points) {
        const lat = Math.round(point[0] * 1e5);
        const lon = Math.round(point[1] * 1e5);
        result += encodeSigned(lat - lastLat) + encodeSigned(lon - lastLon);
        lastLat = lat;
        lastLon = lon;
    }
    return result;
}

function encodeSigned(value: number): string {
    let v = value < 0 ? ~(value << 1) : value << 1;
    let res = '';
    while (v >= 0x20) {
        res += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
        v >>= 5;
    }
    res += String.fromCharCode(v + 63);
    return res;
}

/** Campos de alerta que usa el mapa (los que trae el select de la consulta). */
export type AlertMapInput = Pick<AlertRow, 'severity' | 'area_desc' | 'expires' | 'raw_json'>;

export function generateAlertMapUrl(alerts: AlertMapInput[], apiKey: string): string {
    // Case-insensitive filtering and sorting
    const filteredAlerts = alerts.filter(a => {
        const s = (a.severity || "").toLowerCase();
        return s === "moderate" || s === "severe" || s === "extreme";
    });

    const levels: Record<string, number> = { "moderate": 1, "severe": 2, "extreme": 3 };
    const sortedAlerts = [...filteredAlerts].sort((a, b) =>
        (levels[(b.severity || "").toLowerCase()] || 0) - (levels[(a.severity || "").toLowerCase()] || 0)
    );

    const MAX_URL = 8192;

    // Improved Dark Style (Leaflet-like)
    const darkStyle = '&style=feature:all|element:labels|visibility:off' +
        '&style=feature:landscape|element:geometry|color:0x1a1c1d' +
        '&style=feature:water|element:geometry|color:0x000000' +
        '&style=feature:administrative|element:geometry.stroke|color:0x444444';

    // Base URL. Omit center and zoom if we have paths to allow auto-fitting.
    let baseUrl = "https://maps.googleapis.com/maps/api/staticmap?size=800x600&maptype=roadmap&language=es&key=" + apiKey + darkStyle;

    // If no alerts, fallback to a global view of Spain
    if (sortedAlerts.length === 0) {
        baseUrl += "&center=40,-3&zoom=5";
    }

    let mapUrl = baseUrl;
    const processedPolys = new Set<string>();

    for (const alert of sortedAlerts) {
        const s = (alert.severity || "").toLowerCase();
        const color = s === "extreme" ? "ef4444" : (s === "severe" ? "f97316" : "eab308");
        const isSevere = s === "extreme" || s === "severe";
        // Reduce max points drastically to fit more polygons into the 8192 URL limit
        const maxPoints = isSevere ? 15 : 8;

        const polyData = alert.raw_json?.polygons || (alert.raw_json?.polygon ? [alert.raw_json.polygon] : []);

        for (const rawPoly of polyData) {
            if (processedPolys.has(rawPoly)) continue;
            processedPolys.add(rawPoly);

            const pointsRaw = rawPoly.split(/[\s\n]+/);
            const step = Math.max(1, Math.floor(pointsRaw.length / maxPoints));
            const coords: [number, number][] = [];

            for (let i = 0; i < pointsRaw.length; i += step) {
                const point = pointsRaw[i];
                if (!point) continue;
                const parts = point.split(",");
                if (parts.length === 2) {
                    const lat = parseFloat(parts[0] ?? '');
                    const lon = parseFloat(parts[1] ?? '');
                    if (!isNaN(lat) && !isNaN(lon)) coords.push([lat, lon]);
                }
                if (coords.length >= maxPoints) break;
            }

            const first = coords[0];
            const last = coords[coords.length - 1];
            if (first && last && (Math.abs(first[0] - last[0]) > 0.0001 || Math.abs(first[1] - last[1]) > 0.0001)) {
                coords.push(first);
            }

            if (coords.length >= 3) {
                const encoded = encodePolyline(coords);
                const pathParam = "&path=color:0x" + color + "ff|fillcolor:0x" + color + "88|weight:1|enc:" + encoded;

                if (mapUrl.length + pathParam.length < MAX_URL) {
                    mapUrl += pathParam;
                } else {
                    return mapUrl;
                }
            }
        }
    }
    return mapUrl;
}

// --- Helper: Fetch with configurable retries for AEMET API ---
export async function fetchWithRetry(url: string, options: RequestInit, env: Env, maxRetries: number = 3): Promise<Response> {
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
    
    // Fetch retry delay from config (default to 2 seconds)
    let delaySeconds = 2;
    try {
        const { data } = await supabase.from('app_config').select('value').eq('key', 'aemet_retry_delay_seconds').single();
        if (data && data.value) {
            delaySeconds = parseInt(data.value, 10);
        }
    } catch (_e) {}

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
            const resp = await fetch(url, options);
            // 429 is Too Many Requests
            if (resp.status === 429 && attempt < maxRetries) {
                console.warn(`[AEMET Retry] Attempt ${attempt} returned 429. Retrying in ${delaySeconds} seconds...`);
                await new Promise(resolve => setTimeout(resolve, delaySeconds * 1000));
                continue;
            }
            return resp;
        } catch (err) {
            if (attempt === maxRetries) throw err;
            console.warn(`[AEMET Retry] Attempt ${attempt} failed: ${errMsg(err)}. Retrying in ${delaySeconds} seconds...`);
            await new Promise(resolve => setTimeout(resolve, delaySeconds * 1000));
        }
    }
    throw new Error("Failed after maximum retries");
}

/** Normaliza la API key de AEMET: quita espacios y comillas envolventes
    (frecuentes al copiar el valor de `.dev.vars` al secreto del Worker). */
export function normalizeAemetApiKey(raw: string | undefined): string {
    let key = (raw || '').trim();
    while (
        key.length >= 2 &&
        ((key.startsWith('"') && key.endsWith('"')) || (key.startsWith("'") && key.endsWith("'")))
    ) {
        key = key.slice(1, -1).trim();
    }
    return key;
}

export async function fetchAemetFullPrediction(env: Env): Promise<string> {
    const url = 'https://opendata.aemet.es/opendata/api/prediccion/nacional/hoy';
    const resp = await fetchWithRetry(url, {
        headers: { 'api_key': normalizeAemetApiKey(env.AEMET_API_KEY) }
    }, env);
    if (!resp.ok) throw new Error(`AEMET API error: ${resp.statusText}`);
    const meta = await resp.json() as AemetMetaResponse;
    if (!meta.datos) throw new Error("AEMET API: No data URL found");

    const dataResp = await fetchWithRetry(meta.datos, {}, env);
    if (!dataResp.ok) throw new Error(`AEMET Data download error: ${dataResp.statusText}`);

    const buffer = await dataResp.arrayBuffer();
    const decoder = new TextDecoder('iso-8859-15');
    return decoder.decode(buffer);
}

export async function getActiveAlertsMapUrl(env: Env): Promise<string> {
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
    const now = new Date().toISOString();
    const { data: alerts } = await supabase
        .from('weather_alerts')
        .select('severity, area_desc, expires, raw_json')
        .gt('expires', now);

    return generateAlertMapUrl(alerts || [], env.GOOGLE_MAPS_API_KEY || "");
}
