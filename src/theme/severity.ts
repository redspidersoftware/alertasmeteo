/**
 * Paleta de severidad — fuente única de verdad para contextos que NO
 * admiten variables CSS (SVG de Leaflet, canvas…).
 *
 * El resto de la UI debe usar las variables CSS --sev-* definidas en
 * src/index.css. Mantén ambos valores sincronizados: si cambias uno,
 * cambia el otro.
 */

export const SEVERITY_HEX = {
    red: '#ba1a1a',
    orange: '#f97316',
    yellow: '#eab308',
    green: '#22c55e',
    unknown: '#9ca3af',
} as const;

export type SeverityKey = keyof typeof SEVERITY_HEX;

/** Severidad → hex seguro (cualquier valor desconocido cae en `unknown`). */
export const severityHex = (severity?: string): string =>
    severity && Object.hasOwn(SEVERITY_HEX, severity)
        ? SEVERITY_HEX[severity as SeverityKey]
        : SEVERITY_HEX.unknown;

/** Orden de pintura: de menor a mayor (la mayor queda encima). */
export const SEVERITY_RANK: Record<string, number> = {
    unknown: 0,
    green: 1,
    yellow: 2,
    orange: 3,
    red: 4,
};

/** Etiqueta de chip por severidad (texto sobre fondo sólido). */
export const SEVERITY_LABEL: Record<string, string> = {
    red: 'NIVEL ROJO',
    orange: 'NIVEL NARANJA',
    yellow: 'NIVEL AMARILLO',
    green: 'NIVEL VERDE',
    unknown: 'SIN NIVEL',
};
