import type { HealthState } from '../AdminWidgets';

/* ══════════════ TIPOS DEL PANEL DE ADMINISTRACIÓN ══════════════ */

export interface AdminUser {
    id: string;
    name: string | null;
    email: string;
    phone: string | null;
    postalCode: string | null;
    language: string | null;
    isVerified: boolean;
    createdAt: string;
    preferredSeverities: string[];
    preferredEventTypes: string[];
}

export interface AdminStats { total: number; verified: number; withPostalCode: number }

export interface WorkerUser { id: string; email: string; phone?: string; daily_forecast?: boolean }

export interface WeatherAlert {
    id: string;
    aemet_id?: string;
    event: string;
    severity: string;
    area_desc: string;
    headline?: string;
    description?: string;
    instruction?: string;
    status?: string;
    created_at?: string;
    effective?: string;
    expires?: string;
}

export interface NotifLog {
    id: string;
    type: string;
    recipient?: string;
    alert_id?: string | null;
    created_at: string;
    users?: { name?: string; email?: string } | null;
}

export interface PostalMapping { postal_code: string; aemet_zone_name: string; province: string }

export interface WStats { extreme: number; severe: number; moderate: number; minor: number; total: number }
export interface LStats { email: number; telegram: number; push: number; total: number }

export interface AuditEntry { t: string; who: string; what: string; payload?: string }

export interface ServiceHealth {
    id: string;
    label: string;
    desc: string;
    icon: string;
    color: string;
    last: Date | null;
    state: HealthState;
    hint: string;
    test?: { id: string; path: string; confirm?: string };
}

export interface CoverageInfo {
    pct: number;
    total: number;
    unmapped: { alert: WeatherAlert; missing: string[] }[];
    invalid: PostalMapping[];
    duplicates: string[];
}

/**
 * Brecha proactiva de cobertura: zona AEMET que AEMET menciona en sus alertas
 * (activas o archivadas) pero que no tiene ningún código postal asignado.
 */
export interface ZoneGap {
    /** Nombre original de la zona (como la escribe AEMET) */
    zone: string;
    /** Clave normalizada (comparaciones y snapshot de avisos) */
    key: string;
    /** Nº de alertas ACTIVAS que mencionan la zona */
    active: number;
    /** Severidad más alta entre las alertas activas ('' si no hay activas) */
    severity: string;
    /** Evento de la alerta activa más reciente de entre las más severas */
    event: string | null;
    /** Vigencia de esa alerta (para mostrar "Expira …") */
    expires: string | null;
    /** Última vez que AEMET mencionó la zona (activa o archivada) */
    lastSeen: string | null;
}

export type Tab = 'panel' | 'alertas' | 'notificaciones' | 'usuarios' | 'codigos' | 'mapa' | 'config' | 'tests';

export const TOKEN_KEY = 'meteoalerta-admin-token';
export const ADMIN_USER_KEY = 'meteoalerta-admin-user';
/** Marca de cuándo se inició sesión (el token HMAC caduca a las 12 h) */
export const ADMIN_TS_KEY = 'meteoalerta-admin-ts';
/** Para avisar solo una vez de la caducidad próxima de la sesión */
export const ADMIN_WARNED_KEY = 'meteoalerta-admin-warned';
/** Snapshot de las zonas AEMET sin CP: para avisar solo de las que aparezcan nuevas */
export const GAPS_SNAPSHOT_KEY = 'meteoalerta-admin-zone-gaps';
export const TOTAL_POSTAL_PAGES = 38;

/* Una zona + sus códigos postales, usado por el preview de destinatarios (A1) */
export interface ZoneCoverage {
    zone: string;
    postalCodes: string[];
    province: string;
}
