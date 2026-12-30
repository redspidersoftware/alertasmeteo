import type { WeatherAlert } from '../types';

// Opciones que ofrece la UI de Ajustes (una sola fuente para UI y filtro).
export const PHENOMENA_OPTIONS = [
  'viento', 'lluvia', 'tormentas', 'nieve', 'temperaturas', 'costeros',
  'polvo en suspensión', 'galernas', 'rissagas', 'aludes', 'nieblas',
] as const;

// Mapa fenómeno preferido → palabras clave del `event` de AEMET que lo identifican.
// Se usa para que los toggles de Ajustes filtren de verdad la lista de alertas.
export const PHENOMENA_KEYWORDS: Array<[string, string[]]> = [
  ['viento', ['viento', 'ráfaga', 'rafaga', 'borrasca']],
  ['lluvia', ['lluvia', 'inund', 'precipit']],
  ['tormentas', ['tormenta']],
  ['nieve', ['nieve', 'nevad', 'granizo']],
  ['temperaturas', ['temperatura', 'calor', 'frío', 'frio', 'hielo', 'helada']],
  ['costeros', ['costero', 'oleaje', 'marjalar']],
  ['polvo en suspensión', ['polvo', 'sahara']],
  ['galernas', ['galerna']],
  ['rissagas', ['rissaga']],
  ['aludes', ['alud', 'avalancha']],
  ['nieblas', ['niebla', 'visibilidad']],
];

/** Normaliza nombres antiguos de fenómenos guardados en preferencias. */
export const normalizePhenomenon = (value: string): string => {
  const key = value.trim().toLowerCase();
  return key === 'visibilidad' ? 'nieblas' : key;
};

/**
 * Filtra alertas según las preferencias del usuario.
 *
 * Reglas seguras para una app de protección civil:
 *  - lista vacía → sin filtro en esa dimensión (mejor mostrar de más que ocultar);
 *  - severidad desconocida → se muestra siempre;
 *  - evento no clasificable en ninguna categoría → se muestra siempre.
 */
export const filterAlertsByPreferences = (
  alerts: WeatherAlert[],
  preferredSeverities: string[],
  preferredPhenomena: string[],
): WeatherAlert[] => {
  const sevFilter = preferredSeverities.length > 0 ? new Set(preferredSeverities) : null;
  const phenFilter = preferredPhenomena.length > 0
    ? new Set(preferredPhenomena.map(normalizePhenomenon))
    : null;
  if (!sevFilter && !phenFilter) return alerts;

  return alerts.filter((a) => {
    if (sevFilter && a.severity !== 'unknown' && !sevFilter.has(a.severity)) return false;
    if (phenFilter) {
      const evt = (a.event || '').toLowerCase();
      const matched = PHENOMENA_KEYWORDS.some(
        ([key, words]) => phenFilter.has(key) && words.some((w) => evt.includes(w)),
      );
      const classifiable = PHENOMENA_KEYWORDS.some(([, words]) => words.some((w) => evt.includes(w)));
      // Si el evento no encaja con ninguna categoría conocida, no lo ocultamos.
      if (classifiable && !matched) return false;
    }
    return true;
  });
};
