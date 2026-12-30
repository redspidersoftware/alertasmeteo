/* Precarga ligera de tiles del mapa.
   Calcula los tiles del anillo alrededor del viewport actual y los del
   siguiente nivel de zoom alrededor del centro. Así el primer arrastre y el
   zoom in son instantáneos sin descargar de más. */

export interface TileBounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface CollectTileUrlsOptions {
  maxZoom?: number;
  ring?: number;
  nextZoom?: boolean;
  centerRadius?: number;
}

export interface TilePrefetchOptions {
  createImage?: () => HTMLImageElement;
}

const MAX_LAT = 85.05112878;
const MAX_PREFETCHED = 500;
const prefetched = new Set<string>();

export function tileXFromLng(lng: number, zoom: number): number {
  const n = 2 ** zoom;
  const x = Math.floor(((lng + 180) / 360) * n);
  return Math.min(n - 1, Math.max(0, x));
}

export function tileYFromLat(lat: number, zoom: number): number {
  const n = 2 ** zoom;
  const clamped = Math.min(MAX_LAT, Math.max(-MAX_LAT, lat));
  const rad = (clamped * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n);
  return Math.min(n - 1, Math.max(0, y));
}

export function buildTileUrl(template: string, z: number, x: number, y: number): string {
  return template
    .replace('{z}', String(z))
    .replace('{x}', String(x))
    .replace('{y}', String(y));
}

export function collectPrefetchTileUrls(
  template: string,
  bounds: TileBounds,
  zoom: number,
  options: CollectTileUrlsOptions = {},
): string[] {
  if (!template || !Number.isFinite(zoom)) return [];

  const z = Math.max(0, Math.round(zoom));
  const maxZoom = options.maxZoom ?? 19;
  const ring = Math.max(0, options.ring ?? 1);
  const centerRadius = Math.max(0, options.centerRadius ?? 1);
  const urls: string[] = [];
  const seen = new Set<string>();

  const add = (zz: number, xx: number, yy: number) => {
    const n = 2 ** zz;
    if (xx < 0 || yy < 0 || xx >= n || yy >= n) return;
    const url = buildTileUrl(template, zz, xx, yy);
    if (seen.has(url)) return;
    seen.add(url);
    urls.push(url);
  };

  if (z <= maxZoom) {
    const minX = tileXFromLng(bounds.west, z);
    const maxX = tileXFromLng(bounds.east, z);
    const minY = tileYFromLat(bounds.north, z);
    const maxY = tileYFromLat(bounds.south, z);

    // Anillo de tiles alrededor del viewport (los visibles ya los carga Leaflet).
    if (ring > 0 && maxX - minX <= 30 && maxY - minY <= 30) {
      for (let y = minY - ring; y <= maxY + ring; y++) {
        for (let x = minX - ring; x <= maxX + ring; x++) {
          if (x >= minX && x <= maxX && y >= minY && y <= maxY) continue;
          add(z, x, y);
        }
      }
    }
  }

  // Siguiente zoom alrededor del centro: acelera el zoom in más habitual.
  if ((options.nextZoom ?? true) && z + 1 <= maxZoom) {
    const centerLng = (bounds.west + bounds.east) / 2;
    const centerLat = (bounds.south + bounds.north) / 2;
    const cx = tileXFromLng(centerLng, z + 1);
    const cy = tileYFromLat(centerLat, z + 1);
    for (let dy = -centerRadius; dy <= centerRadius; dy++) {
      for (let dx = -centerRadius; dx <= centerRadius; dx++) {
        add(z + 1, cx + dx, cy + dy);
      }
    }
  }

  return urls;
}

/** Lanza la descarga en segundo plano de las URLs que no se hayan pedido ya. */
export function prefetchTileUrls(
  urls: readonly string[],
  options: TilePrefetchOptions = {},
): number {
  if (prefetched.size > MAX_PREFETCHED) prefetched.clear();
  const makeImage = options.createImage ?? (() => new Image());
  let started = 0;

  for (const url of urls) {
    if (!url || prefetched.has(url)) continue;
    prefetched.add(url);
    const image = makeImage();
    image.decoding = 'async';
    const cleanup = () => {
      image.onload = null;
      image.onerror = null;
    };
    image.onload = cleanup;
    image.onerror = cleanup;
    image.src = url;
    started++;
  }

  return started;
}
