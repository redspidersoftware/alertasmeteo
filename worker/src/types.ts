/* ── Entidades compartidas del Worker ─────────────────────────────────────
   Tipos de las filas que circulan por alertas/notificaciones. Antes todo
   era `any`: cualquier campo mal escrito pasaba sin ruido. Ver ROADMAP
   «Mantenimiento y estructura» (reducción de `: any`). */

/** `raw_json` de la tabla weather_alerts (polígonos AEMET ya extraídos). */
export interface AlertRawJson {
    extracted?: boolean;
    block_index?: number;
    language?: string;
    polygon?: string | null;
    polygons?: string[];
}

/** Fila de weather_alerts (o alerta recién extraída del feed de AEMET). */
export interface AlertRow {
    aemet_id: string;
    sent?: string;
    status?: string;
    msg_type?: string;
    event: string;
    severity: string;
    effective: string;
    expires: string;
    headline?: string | null;
    description?: string | null;
    instruction?: string | null;
    area_desc: string;
    raw_json?: AlertRawJson | null;
    /** Clave de deduplicación de notificaciones (fenómeno + zona). */
    notifKey?: string;
}

/** Fila a insertar en notification_logs (lote de sendUserNotifications). */
export interface NotificationLogRow {
    type: string;
    recipient?: string;
    alert_id?: string | null | undefined;
    user_id?: string | null;
}

/** Suscripción PWA push (tabla push_subscriptions). */
export interface PushSubRow {
    endpoint: string;
    p256dh: string;
    auth: string;
    user_id?: string;
}

/** Fila mínima de users usada por los selectores del dashboard. */
export interface UserLiteRow {
    id: string;
    email: string;
    name?: string | null;
}

/** Cuerpos de petición JSON de las rutas del Worker. */
export interface EmailBody { email?: string }
export interface LoginBody { username?: string; password?: string }
export interface ConfigBody { key?: string; value?: unknown }
export interface PostalMappingBody {
    postal_code?: string;
    aemet_zone_name?: string;
    province?: string;
    old_postal_code?: string;
}
export interface PostalCodeBody { postal_code?: string }
export interface DailyForecastBody { email?: string; daily_forecast?: boolean }
export interface PushSubscribeBody { endpoint?: string; p256dh?: string; auth?: string; user_id?: string }
export interface PushUnsubscribeBody { endpoint?: string }

/** Update del webhook de Telegram (solo lo que usa el Worker). */
export interface TelegramUpdate {
    message?: { text?: string; chat?: { id?: number } };
}

/** Contexto de ejecución de Cloudflare (scheduled/fetch). */
export interface WorkerCtx {
    waitUntil(promise: Promise<unknown>): void;
    passThroughOnException?(): void;
}

/** Respuesta del metadato de la API de AEMET (URL de descarga). */
export interface AemetMetaResponse { estado?: number; descripcion?: string; datos?: string }

/** Evento de ejecución programada del cron de Cloudflare. */
export interface ScheduledEvent { scheduledTime?: number; cron?: string }
