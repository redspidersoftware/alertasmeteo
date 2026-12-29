import { createContext, useContext } from 'react';
import type { useNuevaState } from './useNuevaState';

export type NuevaState = ReturnType<typeof useNuevaState>;

export const NuevaContext = createContext<NuevaState | null>(null);

export function useNueva(): NuevaState {
  const ctx = useContext(NuevaContext);
  if (!ctx) throw new Error('useNueva debe usarse dentro de NuevaPage');
  return ctx;
}
