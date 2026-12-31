import { useCallback, useRef } from 'react';

export const LOADED_TTL = 5 * 60 * 1000;
export const LOADED_TTL_POSTAL = 10 * 60 * 1000; // la base de CP son 38 páginas

/**
 * Control de cargas del panel: TTL por pestaña (evita servir datos caducos)
 * y bloqueo de peticiones duplicadas mientras hay una carga en curso.
 */
export function useAdminLoaders() {
    const loaded = useRef<Map<string, number>>(new Map());
    const inFlight = useRef<Set<string>>(new Set());

    const isFresh = useCallback((key: string): boolean => {
        const t = loaded.current.get(key);
        if (t === undefined) return false;
        return Date.now() - t < (key === 'postal' ? LOADED_TTL_POSTAL : LOADED_TTL);
    }, []);
    const markLoaded = useCallback((key: string): void => { loaded.current.set(key, Date.now()); }, []);
    const beginLoad = useCallback((key: string): boolean => {
        if (inFlight.current.has(key)) return false;
        inFlight.current.add(key);
        return true;
    }, []);
    const endLoad = useCallback((key: string): void => { inFlight.current.delete(key); }, []);
    const clearLoads = useCallback((): void => { loaded.current.clear(); }, []);

    return { loaded, inFlight, isFresh, markLoaded, beginLoad, endLoad, clearLoads };
}

export type AdminLoaders = ReturnType<typeof useAdminLoaders>;
