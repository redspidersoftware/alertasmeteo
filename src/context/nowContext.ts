import { createContext } from 'react';

/**
 * Reloj compartido de la app. `NuevaPage` lo actualiza una sola vez cada
 * 60 s con `useNow` y lo publica aquí para que todas las tarjetas (lista,
 * detalle, tooltip del mapa…) lean el mismo instante sin abrir intervalos.
 * `null` = sin proveedor (un componente aislado usa su propio `useNow`).
 */
export const NowContext = createContext<number | null>(null);
