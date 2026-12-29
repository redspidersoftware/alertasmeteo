/**
 * Paleta de severidad — fuente única de verdad para contextos que NO
 * admiten variables CSS (SVG de Leaflet, canvas…) y para las clases de
 * Tailwind de tarjetas/chips de severidad.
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
export const SEVERITY_RANK = {
    unknown: 0,
    green: 1,
    yellow: 2,
    orange: 3,
    red: 4,
} as const;

/** Ranking seguro de cualquier severidad (AEMET o app); desconocida → 0. */
export const severityRank = (severity?: string): number =>
    severity && Object.hasOwn(SEVERITY_RANK, severity)
        ? SEVERITY_RANK[severity as SeverityKey]
        : 0;

/** Clave normalizada de severidad; cualquier valor desconocido → `unknown`. */
export const severityKey = (severity?: string): SeverityKey =>
    severity && Object.hasOwn(SEVERITY_HEX, severity) ? (severity as SeverityKey) : 'unknown';

/** Etiqueta de chip por severidad (texto sobre fondo sólido). */
export const SEVERITY_LABEL: Record<string, string> = {
    red: 'NIVEL ROJO',
    orange: 'NIVEL NARANJA',
    yellow: 'NIVEL AMARILLO',
    green: 'NIVEL VERDE',
    unknown: 'SIN NIVEL',
};

/** Etiqueta completa con fallback seguro. */
export const severityLabel = (severity?: string): string =>
    severity && Object.hasOwn(SEVERITY_LABEL, severity)
        ? SEVERITY_LABEL[severity]!
        : SEVERITY_LABEL.unknown!;

/** Etiqueta corta en mayúsculas para textos de compartir. */
export const SEVERITY_SHORT_LABEL: Record<string, string> = {
    red: 'ROJA',
    orange: 'NARANJA',
    yellow: 'AMARILLA',
    green: 'VERDE',
    unknown: 'SIN NIVEL',
};

export const severityShortLabel = (severity?: string): string =>
    severity && Object.hasOwn(SEVERITY_SHORT_LABEL, severity)
        ? SEVERITY_SHORT_LABEL[severity]!
        : SEVERITY_SHORT_LABEL.unknown!;

/** Nombre corto con inicial mayúscula para textos de detalle (Rojo, Naranja…). */
export const SEVERITY_NAME: Record<string, string> = {
    red: 'Rojo',
    orange: 'Naranja',
    yellow: 'Amarillo',
    green: 'Verde',
    unknown: 'Sin nivel',
};

export const severityName = (severity?: string): string =>
    severity && Object.hasOwn(SEVERITY_NAME, severity)
        ? SEVERITY_NAME[severity]!
        : SEVERITY_NAME.unknown!;

/**
 * Clases de Tailwind por severidad (literales completos: Tailwind solo genera
 * las clases que ve en el fuente). `bar` = barra/acento o fondo de badge;
 * `chip` = chip de texto; `icon` = icono coloreado.
 */
export const SEVERITY_CARD = {
    red: { bar: 'bg-[var(--sev-red)]', chip: 'text-white bg-[var(--sev-red)]', icon: 'text-[var(--sev-red)]' },
    orange: { bar: 'bg-[var(--sev-orange)]', chip: 'text-white bg-[var(--sev-orange)]', icon: 'text-[var(--sev-orange)]' },
    yellow: { bar: 'bg-[var(--sev-yellow)]', chip: 'text-[var(--sev-yellow-ink)] bg-[var(--sev-yellow-tint)]', icon: 'text-[var(--sev-yellow)]' },
    green: { bar: 'bg-[var(--sev-green)]', chip: 'text-white bg-[var(--sev-green)]', icon: 'text-[var(--sev-green)]' },
    unknown: { bar: 'bg-ink-300', chip: 'text-ink-700 bg-surface-2', icon: 'text-ink-500' },
} as const;

export const severityCard = (severity?: string): { bar: string; chip: string; icon: string } =>
    SEVERITY_CARD[severityKey(severity)];
