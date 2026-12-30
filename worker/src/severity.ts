/* ── Severidades AEMET: fuente única de presentación ──────────────────────
   Antes cada canal (push, Telegram, email, WhatsApp, resumen) tenía su
   propio mapa copiado → etiquetas/emojis/colores que no coincidían entre sí
   (p. ej. Minor salía "Verde" en unos sitios y "Amarillo" en otros).
   Todo el Worker importa de aquí. Ver ROADMAP «Mantenimiento y estructura». */

/** Nombres internos de severidad, de mayor a menor. */
export type SeverityName = 'Extreme' | 'Severe' | 'Moderate' | 'Minor';

/** Nombre en español sin prefijo: 'Rojo' | 'Naranja' | 'Amarillo' | 'Verde'. */
export const SEVERITY_ES: Record<string, string> = {
    Extreme: 'Rojo',
    Severe: 'Naranja',
    Moderate: 'Amarillo',
    Minor: 'Verde',
};

/** Etiqueta con prefijo: 'Nivel Rojo'… */
export const SEVERITY_LABEL: Record<string, string> = {
    Extreme: 'Nivel Rojo',
    Severe: 'Nivel Naranja',
    Moderate: 'Nivel Amarillo',
    Minor: 'Nivel Verde',
};

/** Emoji por severidad. */
export const SEVERITY_EMOJI: Record<string, string> = {
    Extreme: '🔴',
    Severe: '🟠',
    Moderate: '🟡',
    Minor: '🟢',
};

/** Prioridad numérica (mayor = más grave). Claves con la forma de AEMET. */
export const SEVERITY_RANK: Record<string, number> = { Extreme: 4, Severe: 3, Moderate: 2, Minor: 1 };
/** Igual con claves en minúsculas (así vienen en algunas respuestas). */
export const SEVERITY_RANK_LOWER: Record<string, number> = { extreme: 4, severe: 3, moderate: 2, minor: 1 };

/** Color CSS por severidad (usado para filtrar niveles y pintar avisos). */
export const SEVERITY_COLOR: Record<string, string> = {
    Extreme: 'red',
    Severe: 'orange',
    Moderate: 'yellow',
    Minor: 'green',
};

/** Orden de presentación completo (de más a menos grave). */
export const SEVERITY_ORDER: SeverityName[] = ['Extreme', 'Severe', 'Moderate', 'Minor'];
/** Orden para los resúmenes por Telegram: solo Rojo/Naranja/Amarillo
    (comportamiento histórico: `Minor` no aparece en esas secciones). */
export const SEVERITY_ORDER_MAIN: SeverityName[] = ['Extreme', 'Severe', 'Moderate'];

/** { emoji, label } para construir cabeceras de sección. */
export const SEVERITY_META: Record<string, { emoji: string; label: string }> = {
    Extreme: { emoji: '🔴', label: 'Nivel Rojo' },
    Severe: { emoji: '🟠', label: 'Nivel Naranja' },
    Moderate: { emoji: '🟡', label: 'Nivel Amarillo' },
    Minor: { emoji: '🟢', label: 'Nivel Verde' },
};

/** Colores del pill de email por nombre en español → [fondo, texto]. */
export const SEVERITY_PILL_COLORS: Record<string, [string, string]> = {
    Rojo: ['#fee2e2', '#b91c1c'],
    Naranja: ['#ffedd5', '#c2410c'],
    Amarillo: ['#fef9c3', '#a16207'],
    Verde: ['#dcfce7', '#15803d'],
};

export const DEFAULT_SEVERITY_ES = 'Amarillo';
export const DEFAULT_SEVERITY_LABEL = 'Aviso meteorológico';
export const DEFAULT_SEVERITY_EMOJI = '⚠️';

/** Acepta 'Extreme' o 'extreme'; devuelve 'Rojo'… (desconocido → 'Amarillo'). */
export function severityEs(severity?: string | null): string {
    if (!severity) return DEFAULT_SEVERITY_ES;
    return SEVERITY_ES[severity] || SEVERITY_ES[severity.charAt(0).toUpperCase() + severity.slice(1).toLowerCase()] || DEFAULT_SEVERITY_ES;
}

/** 'Nivel Rojo'… (desconocido → `fallback`). */
export function severityLabel(severity?: string | null, fallback: string = DEFAULT_SEVERITY_LABEL): string {
    if (!severity) return fallback;
    return SEVERITY_LABEL[severity] || SEVERITY_LABEL[severity.charAt(0).toUpperCase() + severity.slice(1).toLowerCase()] || fallback;
}

/** Emoji (desconocido → `fallback`). */
export function severityEmoji(severity?: string | null, fallback: string = DEFAULT_SEVERITY_EMOJI): string {
    if (!severity) return fallback;
    return SEVERITY_EMOJI[severity] || SEVERITY_EMOJI[severity.charAt(0).toUpperCase() + severity.slice(1).toLowerCase()] || fallback;
}

/** Prioridad numérica; 'extreme' y 'Extreme' valen lo mismo (0 si se desconoce). */
export function severityRank(severity?: string | null): number {
    if (!severity) return 0;
    return SEVERITY_RANK[severity] ?? SEVERITY_RANK_LOWER[severity.toLowerCase()] ?? 0;
}

/** 'Nivel Rojo 🔴' (etiqueta + emoji); desconocido → `fallback`. */
export function severityLabelEmoji(severity?: string | null, fallback: string = DEFAULT_SEVERITY_LABEL): string {
    const label = severityLabel(severity, '');
    return label ? `${label} ${severityEmoji(severity)}` : fallback;
}

/** { emoji, label } (desconocido → { emoji: '?', label: la propia clave }). */
export function severityMeta(severity: string): { emoji: string; label: string } {
    return SEVERITY_META[severity] || { emoji: '?', label: severity };
}

/** Comparador para ordenar arrays de alertas: la más grave primero. */
export function compareSeverityDesc(a: { severity?: string | null }, b: { severity?: string | null }): number {
    return severityRank(b.severity) - severityRank(a.severity);
}
