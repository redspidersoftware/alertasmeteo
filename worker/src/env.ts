/* ── Variables de entorno del Worker ──────────────────────────────────────
   Definidas como secretos/vars en Cloudflare (ver wrangler.toml). Extraído
   de src/index.ts para que los demás módulos (emails, auth…) puedan
   importarlas sin crear ciclos con el archivo principal. */

export interface Env {
    SUPABASE_URL: string;
    SUPABASE_SERVICE_ROLE_KEY: string;
    AEMET_API_KEY: string;
    TELEGRAM_BOT_TOKEN: string;
    TELEGRAM_CHAT_ID: string;
    GMAIL_USER: string;
    GMAIL_PASS: string;
    VAPID_PUBLIC_KEY: string;
    VAPID_PRIVATE_KEY: string;
    WHATSAPP_API_KEY?: string;
    WHATSAPP_SERVER_URL?: string; // Legacy
    GREEN_API_ID_INSTANCE?: string;
    GREEN_API_TOKEN_INSTANCE?: string;
    GOOGLE_MAPS_API_KEY?: string;
    SESSION_SECRET?: string;
    UNSUBSCRIBE_SECRET?: string; // Firma de los links de baja de los correos
    CORS_ORIGINS?: string; // Orígenes extra permitidos en CORS, separados por coma
    APP_URL?: string; // URL pública del frontend (por defecto alertasmeteo.vercel.app)
    WORKER_URL?: string; // URL pública de este Worker (por defecto workers.dev)
}
