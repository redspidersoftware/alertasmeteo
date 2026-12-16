/**
 * Paleta del panel de administración — fuente única para JS.
 *
 * Aquí viven los hex que necesitan literales (SVG de gráficos, atributos
 * `style`, divIcon de Leaflet, gradientes de StatCard). Los colores que se
 * pintan sobre superficies del panel usan las variables CSS --ok/--warn/
 * --err/--ch-* de src/index.css (con sus variantes .dark); este archivo no
 * debe duplicarlas.
 */

/* ── Severidades AEMET (escala de 4 niveles del admin) ──
   `fg`/`bg` son pares chip autocontenidos (tint sólido + tinta oscura),
   legibles sobre cualquier superficie; `hex` es el color fuerte para
   marcadores de mapa y gráficos. */
export interface AemetSeverity {
    hex: string;
    bg: string;
    fg: string;
    label: string;
    icon: string;
}

export const AEMET_SEV: Record<string, AemetSeverity> = {
    Extreme: { hex: '#b3261e', bg: '#ffdad6', fg: '#93000a', label: 'Extrema', icon: 'crisis_alert' },
    Severe: { hex: '#e65100', bg: '#ffdbcc', fg: '#7b2f00', label: 'Severa', icon: 'warning' },
    Moderate: { hex: '#f59e0b', bg: '#ffea85', fg: '#854d0e', label: 'Moderada', icon: 'error_outline' },
    Minor: { hex: '#0277bd', bg: '#d7e2ff', fg: '#003f87', label: 'Leve', icon: 'info_outline' },
};

export const AEMET_SEV_FALLBACK: AemetSeverity = {
    hex: '#5f6368', bg: '#ebeef3', fg: '#424752', label: 'Info', icon: 'help',
};

/** Orden de dibujo/prioridad (de menor a mayor). */
export const AEMET_SEV_ORDER = ['Extreme', 'Severe', 'Moderate', 'Minor'];

/* ── Colores sólidos para gráficos y chips de dato ── */
export const ADMIN_HEX = {
    neutral: '#5f6368',
    ok: '#16a34a',
    warn: '#f59e0b',
    err: '#b3261e',
    /** Severidad severa (AEMET "Severe") */
    severe: '#e65100',
    /** Severidad menor (AEMET "Minor") */
    minor: '#0277bd',
    brand: '#003f87',
    cyan: '#0891b2',
    email: '#0277bd',
    telegram: '#0088cc',
    push: '#5e35b1',
} as const;

/* ── Gradientes de StatCard (fijo: tile de color con icono blanco) ── */
export const STAT_GRAD = {
    brand: 'linear-gradient(135deg,#003f87,#0056b3)',
    cyan: 'linear-gradient(135deg,#0891b2,#06b6d4)',
    green: 'linear-gradient(135deg,#16a34a,#22c55e)',
    orange: 'linear-gradient(135deg,#f97316,#ea580c)',
} as const;

/* ── Color de cada servicio automatizado (badge de icono) ── */
export const SERVICE_HEX = {
    aemet: '#f97316',
    telegram: '#0088cc',
    daily: '#7c3aed',
    twitter: '#475569',
} as const;
