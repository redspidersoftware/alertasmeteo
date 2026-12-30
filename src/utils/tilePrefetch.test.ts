import { describe, expect, it } from 'vitest';
import {
  buildTileUrl,
  collectPrefetchTileUrls,
  prefetchTileUrls,
  tileXFromLng,
  tileYFromLat,
} from './tilePrefetch';

const OSM = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ESRI = 'https://example.test/tile/{z}/{y}/{x}';

describe('tilePrefetch', () => {
  it('calcula la coordenada X del tile a partir de la longitud', () => {
    expect(tileXFromLng(-180, 0)).toBe(0);
    expect(tileXFromLng(180, 0)).toBe(0);
    expect(tileXFromLng(0, 1)).toBe(1);
    expect(tileXFromLng(179.9, 1)).toBe(1);
    expect(tileXFromLng(-179.9, 1)).toBe(0);
  });

  it('calcula la coordenada Y del tile a partir de la latitud', () => {
    expect(tileYFromLat(0, 1)).toBe(1);
    expect(tileYFromLat(85, 1)).toBe(0);
    expect(tileYFromLat(-85, 1)).toBe(1);
    expect(tileYFromLat(90, 2)).toBe(0);
  });

  it('respeta el orden de los placeholders de la plantilla (OSM y Esri)', () => {
    expect(buildTileUrl(OSM, 5, 15, 12)).toBe('https://tile.openstreetmap.org/5/15/12.png');
    expect(buildTileUrl(ESRI, 5, 15, 12)).toBe('https://example.test/tile/5/12/15');
  });

  it('devuelve lista vacía sin plantilla o con zoom inválido', () => {
    const bounds = { west: -4, south: 39, east: -3, north: 40 };
    expect(collectPrefetchTileUrls('', bounds, 5)).toEqual([]);
    expect(collectPrefetchTileUrls(OSM, bounds, Number.NaN)).toEqual([]);
  });

  it('precarga el anillo del zoom actual y el siguiente zoom alrededor del centro', () => {
    const bounds = { west: -4, south: 39, east: -3, north: 40 };
    const urls = collectPrefetchTileUrls(OSM, bounds, 5, { maxZoom: 18, ring: 1, nextZoom: true, centerRadius: 1 });

    expect(new Set(urls).size).toBe(urls.length);
    expect(urls.some((u) => u.includes('/5/'))).toBe(true);
    expect(urls.some((u) => u.includes('/6/'))).toBe(true);
    expect(urls.length).toBeGreaterThan(9);
  });

  it('permite desactivar el anillo o el siguiente zoom', () => {
    const bounds = { west: -4, south: 39, east: -3, north: 40 };
    const soloSiguiente = collectPrefetchTileUrls(OSM, bounds, 5, { ring: 0, nextZoom: true, centerRadius: 1 });
    const soloAnillo = collectPrefetchTileUrls(OSM, bounds, 5, { ring: 1, nextZoom: false });

    expect(soloSiguiente).toHaveLength(9);
    expect(soloSiguiente.every((u) => u.includes('/6/'))).toBe(true);
    expect(soloAnillo.every((u) => u.includes('/5/'))).toBe(true);
    expect(soloAnillo.length).toBeGreaterThan(0);
  });

  it('no genera URLs por encima del zoom máximo', () => {
    const bounds = { west: -4, south: 39, east: -3, north: 40 };
    expect(collectPrefetchTileUrls(OSM, bounds, 19, { maxZoom: 18, ring: 1, nextZoom: true })).toEqual([]);
  });

  it('descarga cada tile una sola vez y limpia los handlers de la imagen', () => {
    const created: Array<{ src: string; decoding: string; onload: unknown; onerror: unknown }> = [];
    const createImage = () =>
      ({
        src: '',
        decoding: '',
        onload: null,
        onerror: null,
      }) as unknown as HTMLImageElement;

    const start = prefetchTileUrls(['https://tiles.test/1.png', 'https://tiles.test/2.png'], {
      createImage: () => {
        const image = createImage();
        created.push(image as unknown as (typeof created)[number]);
        return image;
      },
    });

    expect(start).toBe(2);
    expect(created.map((i) => i.src)).toEqual(['https://tiles.test/1.png', 'https://tiles.test/2.png']);
    expect(created.every((i) => i.decoding === 'async')).toBe(true);

    const again = prefetchTileUrls(['https://tiles.test/1.png', 'https://tiles.test/3.png'], { createImage });
    expect(again).toBe(1);

    (created[0]?.onload as (() => void) | null)?.();
    expect(created[0]?.onload).toBeNull();
  });
});
