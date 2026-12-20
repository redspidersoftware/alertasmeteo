import { createClient } from '@supabase/supabase-js';
import { postalCodesPageHtml } from './pages/postalCodes';
import { usersPageHtml } from './pages/users';
import { alertsPageHtml } from './pages/alerts';
import { buildLogsPageHtml } from './pages/logs';
import { getDashboardHtml } from './pages/dashboard';
import { getLoginHtml } from './pages/login';
import * as nodemailer from 'nodemailer';
import { buildPushPayload } from '@block65/webcrypto-web-push';
// OAuth 1.0a implemented natively via Web Crypto API (compatible_with Cloudflare Workers)

/* ── Log estructurado: una línea JSON por evento, fácil de filtrar en
   Cloudflare → Workers → Logs / tail. Uso: log.info('cron', 'msg', { k: v })

   Además, TODOS los console.* existentes (llamadas repartidas por el
   archivo) se envuelven abajo para que salgan también como JSON: el
   wrapper extrae el prefijo [Tag] del mensaje como `scope`. La consola
   original se captura antes de envolver para que log.* no se re-envuelva. ── */
type LogContext = Record<string, unknown>;

const rawConsole = {
    log: console.log.bind(console),
    warn: console.warn.bind(console),
    error: console.error.bind(console),
};

function logEvent(level: 'info' | 'warn' | 'error', scope: string, message: string, ctx?: LogContext): void {
    const line = JSON.stringify({ ts: new Date().toISOString(), level, scope, message, ...(ctx || {}) });
    if (level === 'error') rawConsole.error(line);
    else if (level === 'warn') rawConsole.warn(line);
    else rawConsole.log(line);
}

const log = {
    info: (scope: string, message: string, ctx?: LogContext) => logEvent('info', scope, message, ctx),
    warn: (scope: string, message: string, ctx?: LogContext) => logEvent('warn', scope, message, ctx),
    error: (scope: string, message: string, ctx?: LogContext) => logEvent('error', scope, message, ctx),
};

function fmtArg(a: unknown): string {
    if (typeof a === 'string') return a;
    if (a instanceof Error) return a.message;
    if (a === null || a === undefined) return String(a);
    try { return JSON.stringify(a); } catch { return String(a); }
}

// Envuelve console.log/warn/error: mensaje JSON con scope = [Tag] del texto.
// Si el runtime no permite reasignar, cada método se queda en su sitio.
(function wrapConsole(): void {
    const wrap = (level: 'info' | 'warn' | 'error') =>
        (...args: unknown[]) => {
            const first = args.length ? fmtArg(args[0]) : '';
            const tag = first.match(/^\[([^\]]+)\]/);
            const scope = tag ? tag[1].trim().toLowerCase() : 'app';
            const rest = args.slice(1).map(fmtArg).filter(s => s.length > 0).join(' ');
            logEvent(level, scope, rest ? `${first} ${rest}` : first);
        };
    try { console.log = wrap('info'); } catch { /* solo lectura */ }
    try { console.warn = wrap('warn'); } catch { /* solo lectura */ }
    try { console.error = wrap('error'); } catch { /* solo lectura */ }
})();

export interface Env {
    SUPABASE_URL: string;
    SUPABASE_SERVICE_ROLE_KEY: string;
    AEMET_API_KEY: string;
    TELEGRAM_BOT_TOKEN: string;
    TELEGRAM_CHAT_ID: string;
    GMAIL_USER: string;
    GMAIL_PASS: string;
    RESEND_API_KEY?: string;
    VAPID_PUBLIC_KEY: string;
    VAPID_PRIVATE_KEY: string;
    WHATSAPP_API_KEY?: string;
    WHATSAPP_SERVER_URL?: string; // Legacy
    GREEN_API_ID_INSTANCE?: string;
    GREEN_API_TOKEN_INSTANCE?: string;
    GOOGLE_MAPS_API_KEY?: string;
    SESSION_SECRET?: string;
    CORS_ORIGINS?: string; // Orígenes extra permitidos en CORS, separados por coma
    TWITTER_API_KEY?: string;
    TWITTER_API_SECRET?: string;
    TWITTER_ACCESS_TOKEN?: string;
    TWITTER_ACCESS_SECRET?: string;
    TWEET_WEBHOOK_URL?: string; // Webhook URL for posting to X/Twitter (Make.com, n8n, Pipedream, etc.)
}

/* ── Robustez del cron ─────────────────────────────────────────────
   · Lock con TTL en app_config: si una ejecución sigue en marcha, la
     siguiente no se solapa (y si el Worker muere, el lock expira solo).
   · Contador de fallos consecutivos por tarea: al recuperarse se resetea;
     a los 3 fallos seguidos se avisa por Telegram (fallback email) y
     después cada 12 (≈1 h con cron de 5 min) mientras persista.       */
type SupabaseRT = ReturnType<typeof createClient>;

const ALERTS_LOCK_KEY = 'alerts_check_lock_until';
const ALERTS_FAILS_KEY = 'alerts_check_fail_count';
const DAILY_FAILS_KEY = 'daily_forecast_fail_count';
const DAILY_SUMMARY_FAILS_KEY = 'daily_summary_fail_count';
const TWITTER_FAILS_KEY = 'twitter_fail_count';
const ALERTS_LOCK_TTL_MS = 10 * 60 * 1000; // 10 min: lock autoliberable
const FAIL_ALERT_THRESHOLD = 3;            // primer aviso a los 3 fallos seguidos
const FAIL_ALERT_EVERY = 12;               // y después cada 12 fallos

async function cfgGet(supabase: SupabaseRT, key: string): Promise<string | null> {
    try {
        const { data, error } = await supabase.from('app_config').select('value').eq('key', key).maybeSingle();
        if (error) return null; // null = error de consulta (no confundir con "sin fila")
        const v = (data as any)?.value;
        if (v === null || v === undefined) return '';
        return String(v).replace(/^"|"$/g, '');
    } catch { return null; }
}

async function cfgSet(supabase: SupabaseRT, key: string, value: string, description?: string): Promise<boolean> {
    try {
        const row: Record<string, unknown> = { key, value };
        if (description) row.description = description;
        const { error } = await supabase.from('app_config').upsert(row, { onConflict: 'key' });
        if (error) { log.warn('config', 'upsert failed', { key, error: error.message }); return false; }
        return true;
    } catch (e: any) {
        log.warn('config', 'upsert error', { key, error: e?.message });
        return false;
    }
}

/* ══ Seguridad del Worker ══════════════════════════════════════════
   · CORS con lista blanca: solo la app, el propio Worker y localhost
     (antes se reflejaba cualquier Origin con credenciales).
   · Sesión con caducidad (12 h) y revocación global por logout.
   · Contraseña del dashboard guardada como hash HMAC con salt (auto-
     migración desde el valor en claro en el primer login).
   · Rate-limit de login persistente en app_config (por usuario y por IP).
   ─────────────────────────────────────────────────────────────────── */

const WORKER_ORIGIN = 'https://aemet-supabase-service.alertasmeteo.workers.dev';
const ALLOWED_ORIGINS = new Set([
    'https://alertasmeteo.vercel.app',
    'https://www.alertasmeteo.vercel.app',
    WORKER_ORIGIN,
    'http://localhost:5173',
    'http://127.0.0.1:5173',
]);

function isAllowedOrigin(origin: string, env?: Env): boolean {
    if (ALLOWED_ORIGINS.has(origin)) return true;
    const extra = (env?.CORS_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
    return extra.includes(origin);
}

/** Cabeceras CORS: solo se refleja el Origin si está en la lista blanca. */
function corsHeadersFor(request: Request, env?: Env): Record<string, string> {
    const headers: Record<string, string> = {
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, Cookie',
        'Access-Control-Max-Age': '86400',
        'Vary': 'Origin',
    };
    const reqOrigin = request.headers.get('Origin');
    if (reqOrigin && isAllowedOrigin(reqOrigin, env)) {
        headers['Access-Control-Allow-Origin'] = reqOrigin;
        headers['Access-Control-Allow-Credentials'] = 'true';
    }
    return headers;
}

/** El secret es obligatorio: sin él no se firma ni se verifica ninguna sesión. */
function requireSessionSecret(env: Env): string {
    const s = env.SESSION_SECRET;
    if (!s || s === 'default-secret-change-me') {
        throw new Error('SESSION_SECRET no está configurado en los secrets del Worker (npx wrangler secret put SESSION_SECRET)');
    }
    return s;
}

/** Comparación de cadenas en tiempo constante (no filtra la longitud ni el fallo por tiempo). */
function timingSafeEqualStr(a: string, b: string): boolean {
    const ab = new TextEncoder().encode(a);
    const bb = new TextEncoder().encode(b);
    const len = Math.max(ab.length, bb.length, 1);
    let diff = ab.length === bb.length ? 0 : 1;
    for (let i = 0; i < len; i++) diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
    return diff === 0;
}

function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

/* ── Sesión: token firmado con caducidad y revocación ── */
const SESSION_TTL_SECONDS = 12 * 60 * 60; // 12 h (antes: eterno)
const SESSION_NOT_BEFORE_KEY = 'dashboard_session_not_before';

async function hmacBase64(secret: string, message: string): Promise<string> {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
    return btoa(String.fromCharCode(...new Uint8Array(sig)));
}

/** Token = firma(base64).iat.exp — la firma cubre usuario y ambas fechas. */
async function createSessionToken(username: string, secret: string): Promise<{ token: string; expiresAt: number }> {
    const iat = Math.floor(Date.now() / 1000);
    const exp = iat + SESSION_TTL_SECONDS;
    const sig = await hmacBase64(secret, `${username}:${iat}:${exp}`);
    return { token: `${sig}.${iat}.${exp}`, expiresAt: exp };
}

type SessionCheck = { ok: boolean; reason?: string };

async function verifySessionToken(sessionToken: string, env: Env): Promise<SessionCheck> {
    const colonIdx = sessionToken.indexOf(':');
    if (colonIdx === -1) return { ok: false, reason: 'formato' };
    const user = sessionToken.substring(0, colonIdx);
    const parts = sessionToken.substring(colonIdx + 1).split('.');
    if (parts.length !== 3) return { ok: false, reason: 'token antiguo o inválido' };
    const [sig, iatStr, expStr] = parts;
    const iat = parseInt(iatStr, 10);
    const exp = parseInt(expStr, 10);
    if (!Number.isFinite(iat) || !Number.isFinite(exp)) return { ok: false, reason: 'fechas inválidas' };
    if (exp <= Math.floor(Date.now() / 1000)) return { ok: false, reason: 'caducado' };

    const expected = await hmacBase64(requireSessionSecret(env), `${user}:${iat}:${exp}`);
    if (!timingSafeEqualStr(expected, sig)) return { ok: false, reason: 'firma inválida' };

    // Revocación global (logout): tokens emitidos antes de esa fecha no valen.
    try {
        const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
        const raw = await cfgGet(supabase, SESSION_NOT_BEFORE_KEY);
        const notBefore = parseInt(raw || '0', 10) || 0;
        if (iat < notBefore) return { ok: false, reason: 'revocado por logout' };
    } catch {
        // Sin Supabase no podemos revocar; la firma y la caducidad siguen vigentes.
    }
    return { ok: true };
}

/* ── Contraseña del dashboard: hash con salt (se auto-migra desde claro) ── */
const PASS_HASH_PREFIX = 'hmac-sha256$';

async function hashPassword(password: string, secret: string): Promise<string> {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const saltB64 = btoa(String.fromCharCode(...salt));
    const mac = await hmacBase64(secret, `v1:${saltB64}:${password}`);
    return `${PASS_HASH_PREFIX}${saltB64}$${mac}`;
}

async function verifyPassword(password: string, stored: string, secret: string): Promise<boolean> {
    if (stored.startsWith(PASS_HASH_PREFIX)) {
        const [, saltB64, mac] = stored.split('$');
        if (!saltB64 || !mac) return false;
        const candidate = await hmacBase64(secret, `v1:${saltB64}:${password}`);
        return timingSafeEqualStr(candidate, mac);
    }
    // Valor legado en claro: comparación en tiempo constante (se migrará tras el login).
    return timingSafeEqualStr(password, stored);
}

/* ── Rate-limit de login persistente (por usuario y por IP) ── */
const LOGIN_FAIL_USER_PREFIX = 'login_fails_user_';
const LOGIN_FAIL_IP_PREFIX = 'login_fails_ip_';
const LOGIN_MAX_USER_FAILS = 5;
const LOGIN_MAX_IP_FAILS = 20;
const LOGIN_LOCK_MS = 15 * 60 * 1000; // 15 min de bloqueo
const LOGIN_FAIL_DELAY_MS = 400;      // retardo en cada fallo (fuerza bruta)

/** Minutos restantes de bloqueo (0 = sin bloqueo). Sin fila o sin BD → sin bloqueo. */
async function loginLockMinutes(supabase: SupabaseRT, keys: string[]): Promise<number> {
    let maxRemaining = 0;
    for (const key of keys) {
        const raw = await cfgGet(supabase, key);
        if (!raw) continue;
        const until = parseInt(raw.split('.')[1] || '0', 10) || 0;
        const remaining = until - Date.now();
        if (remaining > 0) maxRemaining = Math.max(maxRemaining, Math.ceil(remaining / 60000));
    }
    return maxRemaining;
}

async function registerLoginFailure(supabase: SupabaseRT, key: string, maxFails: number): Promise<void> {
    const raw = await cfgGet(supabase, key);
    const parts = (raw || '0.0').split('.');
    const count = (parseInt(parts[0], 10) || 0) + 1;
    const alreadyLocked = parseInt(parts[1], 10) || 0;
    const until = count >= maxFails ? Date.now() + LOGIN_LOCK_MS : alreadyLocked;
    await cfgSet(supabase, key, `${count}.${until}`, 'Intentos fallidos de login; se bloquea al llegar al máximo');
    log.warn('auth', 'login attempt failed', { target: key, count, locked: until > Date.now() });
}

async function clearLoginFailures(supabase: SupabaseRT, keys: string[]): Promise<void> {
    for (const key of keys) {
        await cfgSet(supabase, key, '0.0', 'Intentos fallidos de login; se bloquea al llegar al máximo');
    }
}

/** Ejecuta la comprobación de alertas con lock anti-solape y contadores de fallo. */async function runAlertsCheck(env: Env): Promise<void> {
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
    const now = Date.now();

    const lockRaw = await cfgGet(supabase, ALERTS_LOCK_KEY);
    const lockUntil = parseInt(lockRaw || '0', 10) || 0;
    if (now < lockUntil) {
        log.warn('cron', 'alerts check skipped: previous run still in progress', { lockUntil: new Date(lockUntil).toISOString() });
        return;
    }

    // Reclamar lock y marcar inicio ANTES de trabajar (aunque el proceso muera, el TTL lo libera)
    await cfgSet(supabase, ALERTS_LOCK_KEY, String(now + ALERTS_LOCK_TTL_MS), 'Fin (ms) del lock del cron de alertas; TTL 10 min');
    await cfgSet(supabase, 'last_alerts_check_time', String(now), 'Inicio (ms) de la última comprobación de alertas AEMET');

    try {
        await handleAlerts(env);
        await recordCronResult(supabase, env, { scope: 'alerts', counterKey: ALERTS_FAILS_KEY, ok: true });
    } catch (err: any) {
        await recordCronResult(supabase, env, { scope: 'alerts', counterKey: ALERTS_FAILS_KEY, ok: false, error: err?.message || String(err) });
    } finally {
        await cfgSet(supabase, ALERTS_LOCK_KEY, '0', 'Fin (ms) del lock del cron de alertas; TTL 10 min');
    }
}

async function recordCronResult(
    supabase: SupabaseRT,
    env: Env,
    opts: { scope: string; counterKey: string; ok: boolean; error?: string }
): Promise<void> {
    const { scope, counterKey, ok, error } = opts;

    if (ok) {
        const prevRaw = await cfgGet(supabase, counterKey);
        const prev = prevRaw === null ? 0 : (parseInt(prevRaw || '0', 10) || 0);
        if (prev > 0) await cfgSet(supabase, counterKey, '0', 'Fallos consecutivos del cron (reset al recuperarse)');
        log.info('cron', `${scope}: OK`, prev > 0 ? { recoveredAfterFails: prev } : undefined);
        return;
    }

    const prevRaw = await cfgGet(supabase, counterKey);
    if (prevRaw === null) {
        // Sin persistencia posible (Supabase caído): avisamos en cuanto haya un fallo
        log.error('cron', `${scope}: failed (no se pudo persistir el contador)`, { error });
        await notifyCronFailure(env, scope, 1, error || 'error desconocido');
        return;
    }

    const count = (parseInt(prevRaw || '0', 10) || 0) + 1;
    await cfgSet(supabase, counterKey, String(count), 'Fallos consecutivos del cron');
    log.error('cron', `${scope}: failed`, { consecutive: count, error });
    if (count === FAIL_ALERT_THRESHOLD || count % FAIL_ALERT_EVERY === 0) {
        await notifyCronFailure(env, scope, count, error || 'error desconocido');
    }
}

async function notifyCronFailure(env: Env, scope: string, consecutive: number, error: string): Promise<void> {
    const text = `⚠️ MeteoAlerta — el cron "${scope}" falla ${consecutive} veces seguidas\n\n` +
        `Error: ${error}\n` +
        `Hora: ${new Date().toLocaleString('es-ES', { timeZone: 'Europe/Madrid' })}\n\n` +
        `Revisa los logs del Worker en el dashboard de Cloudflare.`;
    log.warn('cron', 'sending failure alert', { scope, consecutive });

    // 1) Telegram (chat de administración del propio Worker)
    if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
        try {
            const r = await sendTelegramMessage(env.TELEGRAM_CHAT_ID, text, env, ''); // sin parse_mode: el error puede contener caracteres Markdown
            if (r.success) return;
            log.warn('cron', 'telegram alert failed', { message: r.message });
        } catch (e: any) {
            log.warn('cron', 'telegram alert error', { error: e?.message });
        }
    }

    // 2) Fallback: email al administrador (GMAIL_USER es el buzón remitente)
    if (env.GMAIL_USER && env.GMAIL_PASS) {
        try {
            const transporter = nodemailer.createTransport({ service: 'gmail', auth: { user: env.GMAIL_USER, pass: env.GMAIL_PASS } });
            await transporter.sendMail({
                from: `"MeteoAlerta" <${env.GMAIL_USER}>`,
                to: env.GMAIL_USER,
                subject: `⚠️ Cron de MeteoAlerta fallando (${scope}: ${consecutive}×)`,
                text,
            });
            log.info('cron', 'failure alert sent by email', { scope, consecutive });
            return;
        } catch (e: any) {
            log.error('cron', 'email alert failed', { error: e?.message });
        }
    }

    log.error('cron', 'no channel available for failure alert', { scope, consecutive });
}

export default {
    async scheduled(event: any, env: Env, ctx: any) {
        log.info('cron', 'scheduled run started', { at: new Date().toISOString() });

        // 1. Check dynamic cron interval
        try {
            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            const { data: config, error: configError } = await supabase.from('app_config').select('key, value');

            if (configError) {
                log.error('cron', 'config fetch failed', { error: configError.message });
                // Fallback: run handleAlerts anyway (con lock y contadores de fallo)
                ctx.waitUntil(runAlertsCheck(env).catch((e: any) => log.error('cron', 'fallback check failed', { error: e?.message || String(e) })));
            } else {
                const checkIntervalMin = parseInt(config?.find(r => r.key === 'aemet_check_interval_minutes')?.value || '15', 10);
                const lastCheckTimeStr = config?.find(r => r.key === 'last_alerts_check_time')?.value || '0';
                const lastCheckTime = parseInt(String(lastCheckTimeStr).replace(/^"|"$/g, ''), 10) || 0;
                const nowMs = Date.now();

                const timeSinceLastCheckMin = (nowMs - lastCheckTime) / (1000 * 60);

                if (timeSinceLastCheckMin >= checkIntervalMin) {
                    log.info('cron', 'alerts check due', { sinceMin: Number(timeSinceLastCheckMin.toFixed(2)), intervalMin: checkIntervalMin });
                    // Lock con TTL + contadores de fallo/aviso dentro de runAlertsCheck
                    ctx.waitUntil(runAlertsCheck(env));
                } else {
                    log.info('cron', 'alerts check skipped by interval', { sinceMin: Number(timeSinceLastCheckMin.toFixed(2)), intervalMin: checkIntervalMin });
                }

                // 2. Dynamic Daily Forecast Check
                const targetTime = config?.find(r => r.key === 'daily_forecast_time')?.value || '08:30';
                const lastSentId = (config?.find(r => r.key === 'last_daily_sent_id')?.value || '').toString().replace(/^"|"$/g, '');

                const now = new Date();
                const madridFmt = new Intl.DateTimeFormat('es-ES', {
                    timeZone: 'Europe/Madrid',
                    hour: '2-digit', minute: '2-digit',
                    year: 'numeric', month: '2-digit', day: '2-digit',
                    hour12: false
                });

                const parts = madridFmt.formatToParts(now);
                const hour = parts.find(p => p.type === 'hour')?.value;
                const minute = parts.find(p => p.type === 'minute')?.value;
                const day = parts.find(p => p.type === 'day')?.value;
                const month = parts.find(p => p.type === 'month')?.value;
                const year = parts.find(p => p.type === 'year')?.value;

                const currentTimeStr = `${hour}:${minute}`;
                const currentDateStr = `${day}/${month}/${year}`;
                const currentTargetId = `${currentDateStr} ${targetTime}`;

                log.info('cron', 'daily automation check', { time: currentTimeStr, target: targetTime, lastSentId });

                if (currentTimeStr >= targetTime && lastSentId !== currentTargetId) {
                    log.info('cron', 'daily forecast due', { target: targetTime });
                    ctx.waitUntil((async () => {
                        try {
                            const result = await sendDailyForecastsToAll(env);
                            if (result.success) {
                                const { error: upsertErr } = await supabase.from('app_config').upsert({ key: 'last_daily_sent_id', value: currentTargetId }, { onConflict: 'key' });
                                if (upsertErr) {
                                    log.error('cron', 'daily forecast: last_sent_id update failed', { error: upsertErr.message, id: currentTargetId });
                                } else {
                                    log.info('cron', 'daily forecast sent', { id: currentTargetId, count: result.count });
                                }
                                await recordCronResult(supabase, env, { scope: 'daily-forecast', counterKey: DAILY_FAILS_KEY, ok: true });
                            } else {
                                await recordCronResult(supabase, env, { scope: 'daily-forecast', counterKey: DAILY_FAILS_KEY, ok: false, error: result.message || 'distribution failed' });
                            }
                        } catch (err: any) {
                            await recordCronResult(supabase, env, { scope: 'daily-forecast', counterKey: DAILY_FAILS_KEY, ok: false, error: err?.message || String(err) });
                        }
                    })());
                }

                // 3. Dynamic Twitter Forecast Check
                const twitterHoursConf = config?.find(r => r.key === 'twitter_forecast_hours')?.value;
                let twitterHours = [8, 20]; // Por defecto 8h y 20h
                if (twitterHoursConf) {
                    try { twitterHours = JSON.parse(twitterHoursConf); } catch(e) {}
                }
                const lastTwitterSentId = (config?.find(r => r.key === 'last_twitter_sent_id')?.value || '').toString().replace(/^"|"$/g, '');
                
                const madridHourNum = parseInt(hour || '0', 10);
                const currentTwitterTargetId = `${currentDateStr} H${madridHourNum}`;

                if (twitterHours.includes(madridHourNum) && lastTwitterSentId !== currentTwitterTargetId) {
                    log.info('cron', 'twitter forecast due', { hour: madridHourNum });
                    ctx.waitUntil((async () => {
                        const hasChannel = !!(env.TWEET_WEBHOOK_URL || (env.TWITTER_API_KEY && env.TWITTER_ACCESS_TOKEN));
                        let posted = false;
                        let failMsg: string | undefined;
                        try {
                            const result = await getTwitterPredictionText(env, 'https://alertasmeteo.vercel.app');
                            if (result.success && result.text) {
                                // Prefer Make.com webhook (free)
                                if (env.TWEET_WEBHOOK_URL) {
                                    const makeResult = await postTweetViaWebhook(result.text, env.TWEET_WEBHOOK_URL);
                                    if (makeResult.success) {
                                        posted = true;
                                        log.info('cron', 'tweet posted', { via: 'make.com' });
                                    } else {
                                        failMsg = `make.com: ${makeResult.error}`;
                                        log.error('cron', 'tweet failed', { via: 'make.com', error: makeResult.error });
                                    }
                                }
                                // Fallback: direct Twitter API
                                if (!posted && env.TWITTER_API_KEY && env.TWITTER_ACCESS_TOKEN) {
                                    const postResult = await postTweetToX(result.text, env);
                                    if (postResult.success) {
                                        posted = true;
                                        log.info('cron', 'tweet posted', { via: 'api', id: postResult.tweetId });
                                    } else {
                                        failMsg = `api: ${postResult.error}`;
                                        log.error('cron', 'tweet failed', { via: 'api', error: postResult.error });
                                    }
                                }
                                if (posted) {
                                    await supabase.from('app_config').upsert({ key: 'last_twitter_sent_id', value: currentTwitterTargetId }, { onConflict: 'key' });
                                    log.info('cron', 'twitter last_sent_id updated', { id: currentTwitterTargetId });
                                }
                            } else if (hasChannel) {
                                failMsg = result.message || 'getTwitterPredictionText no devolvió texto';
                            }
                        } catch (e: any) {
                            failMsg = e?.message || String(e);
                            log.error('cron', 'twitter forecast failed', { error: failMsg });
                        }
                        // Contador de fallos (solo si hay canal configurado; si no,
                        // no es un fallo, simplemente no se publica nada).
                        if (hasChannel) {
                            await recordCronResult(supabase, env, {
                                scope: 'twitter',
                                counterKey: TWITTER_FAILS_KEY,
                                ok: posted,
                                error: posted ? undefined : failMsg || 'no se pudo publicar el tweet',
                            });
                        }
                    })());
                }
            }
        } catch (err: any) {
            log.error('cron', 'scheduled run failed', { error: err?.message || String(err) });
        }
    },

    // Proxy fetch to decorate all responses with dynamic CORS headers
    async fetch(request: Request, env: Env, ctx: any) {
        // Lista blanca: solo se refleja el Origin si está permitido; si no, la
        // respuesta viaja sin Access-Control-Allow-Origin y el navegador la bloquea.
        const corsHeaders = corsHeadersFor(request, env);

        if (request.method === 'OPTIONS') {
            return new Response(null, {
                status: 204,
                headers: corsHeaders
            });
        }

        try {
            const response = await this.handleRequest(request, env, ctx);

            // If it's a redirect, handle it gracefully for cross-site fetches that expect JSON
            const accept = request.headers.get('Accept') || '';
            const contentType = request.headers.get('Content-Type') || '';
            const isApiRequest = accept.includes('application/json') || contentType.includes('application/json');

            if (response.status === 302 && isApiRequest) {
                const location = response.headers.get('Location');
                return new Response(JSON.stringify({ success: true, redirect: location }), {
                    status: 200,
                    headers: {
                        'Content-Type': 'application/json',
                        ...corsHeaders
                    }
                });
            }

            const newHeaders = new Headers(response.headers);
            // Puerta única: lo que lleve el handler (p. ej. algún '*' heredado)
            // se elimina y solo se reinserta si el Origin está permitido.
            newHeaders.delete('Access-Control-Allow-Origin');
            newHeaders.delete('Access-Control-Allow-Credentials');
            for (const [key, value] of Object.entries(corsHeaders)) {
                newHeaders.set(key, value);
            }

            return new Response(response.body, {
                status: response.status,
                statusText: response.statusText,
                headers: newHeaders
            });
        } catch (err: any) {
            return new Response(JSON.stringify({ success: false, message: err.message }), {
                status: 500,
                headers: {
                    'Content-Type': 'application/json',
                    ...corsHeaders
                }
            });
        }
    },

    async handleRequest(request: Request, env: Env, ctx: any) {
        const url = new URL(request.url);
        const pathname = url.pathname;

        // CORS con lista blanca disponible para todos los handlers de esta función.
        // `origin` se conserva con su semántica original ('*' si no viene Origin)
        // porque varios handlers lo usan para decidir JSON vs. redirect.
        // El secret se valida donde se usa (login y verificación de sesión) para no
        // tumbar rutas públicas como /api/alerts o el webhook de Telegram.
        const origin = request.headers.get('Origin') || '*';
        const corsHeaders = corsHeadersFor(request, env);

        // CORS preflight requests (en la práctica ya lo contesta el wrapper `fetch`)
        if (request.method === 'OPTIONS') {
            return new Response(null, {
                status: 204,
                headers: corsHeaders
            });
        }

        // --- Custom recovery email endpoint ---
        if (pathname === '/api/send-recovery-email' && request.method === 'POST') {
            try {
                const body = await request.json() as any;
                const { email } = body;
                if (!email) {
                    return new Response(JSON.stringify({ success: false, message: 'Email is required' }), {
                        status: 400,
                        headers: {
                            'Content-Type': 'application/json',
                            ...corsHeaders
                        }
                    });
                }

                const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
                
                // Check if user exists first to prevent auth.admin errors and protect privacy
                const { data: { users }, error: listError } = await supabase.auth.admin.listUsers();
                if (listError) {
                    return new Response(JSON.stringify({ success: false, message: `Failed to check user existence: ${listError.message}` }), {
                        status: 500,
                        headers: {
                            'Content-Type': 'application/json',
                            ...corsHeaders
                        }
                    });
                }

                const userExists = users.some(u => u.email?.toLowerCase() === email.toLowerCase());
                if (!userExists) {
                    // Return success true even if user doesn't exist for security reasons (avoid enumeration)
                    return new Response(JSON.stringify({ success: true, message: 'Recovery email sent if the user exists.' }), {
                        headers: {
                            'Content-Type': 'application/json',
                            ...corsHeaders
                        }
                    });
                }

                // Generate recovery link
                const { data, error } = await supabase.auth.admin.generateLink({
                    type: 'recovery',
                    email: email,
                    options: {
                        redirectTo: 'https://alertasmeteo.vercel.app/'
                    }
                });

                if (error) {
                    return new Response(JSON.stringify({ success: false, message: error.message }), {
                        status: 500,
                        headers: {
                            'Content-Type': 'application/json',
                            ...corsHeaders
                        }
                    });
                }

                const recoveryLink = data.properties.action_link;

                // Send premium email using Gmail SMTP
                const transporter = nodemailer.createTransport({
                    service: 'gmail',
                    auth: { user: env.GMAIL_USER, pass: env.GMAIL_PASS }
                });

                const emailHtml = maPage('Restablecer contraseña', `
                    <div style="text-align:center;margin:4px 0 18px;">
                        <span style="display:inline-block;width:52px;height:52px;line-height:52px;border-radius:50%;background:linear-gradient(135deg,#003f87,#2563eb);color:#ffffff;font-size:24px;text-align:center;">🔑</span>
                    </div>
                    <h1 class="ma-h1" style="margin:0 0 14px;font-size:24px;font-weight:700;color:#1e293b;letter-spacing:-0.5px;text-align:center;">Restablecer contraseña</h1>
                    <p style="margin:0 0 16px;font-size:15px;color:#1e293b;line-height:1.65;">Hola,</p>
                    <p style="margin:0 0 8px;font-size:15px;color:#1e293b;line-height:1.65;">Recibimos una solicitud para restablecer la contraseña de tu cuenta asociada al correo <strong>${maEscape(email)}</strong>. Puedes cambiar tu contraseña haciendo clic en el botón de abajo:</p>
                    ${maButton(recoveryLink, 'Restablecer contraseña')}
                    <p style="margin:16px 0 0;font-size:13.5px;color:#64748b;line-height:1.6;">Este enlace de restablecimiento es de un solo uso y caducará en 1 hora.</p>
                    <div style="margin-top:18px;background:#fffbeb;border-left:3px solid #f59e0b;border-radius:0 10px 10px 0;padding:14px 16px;">
                        <p style="margin:0;font-size:13.5px;color:#92400e;line-height:1.6;">Si tú no has solicitado este cambio, puedes ignorar este correo de forma segura. Tu contraseña seguirá siendo la misma.</p>
                    </div>
                `, { appUrl: 'https://alertasmeteo.vercel.app/' })

                await transporter.sendMail({
                    from: `"MeteoAlerta" <${env.GMAIL_USER}>`,
                    to: email,
                    subject: `🔑 Restablecer contraseña - MeteoAlerta`,
                    html: emailHtml,
                    text: `Hola,\n\nRecibimos una solicitud para restablecer la contraseña de tu cuenta asociada al correo ${email}. Puedes cambiar tu contraseña haciendo clic en el siguiente enlace:\n\n${recoveryLink}\n\nEste enlace de restablecimiento es de un solo uso y caducará en 1 hora.\n\nSi tú no has solicitado este cambio, puedes ignorar este correo de forma segura.\n\n© 2026 MeteoAlerta.`
                });

                return new Response(JSON.stringify({ success: true, message: 'Recovery email sent successfully' }), {
                    headers: {
                        'Content-Type': 'application/json',
                        ...corsHeaders
                    }
                });

            } catch (err: any) {
                return new Response(JSON.stringify({ success: false, message: err.message }), {
                    status: 500,
                    headers: {
                        'Content-Type': 'application/json',
                        ...corsHeaders
                    }
                });
            }
        }

        // --- Login page / API ---
        if (pathname === '/login') {
            if (request.method === 'POST') {
                let username = '';
                let password = '';

                const contentType = request.headers.get('Content-Type') || '';
                if (contentType.includes('application/json')) {
                    try {
                        const body = await request.json() as any;
                        username = body.username || '';
                        password = body.password || '';
                    } catch (e) {}
                } else {
                    try {
                        const body = await request.formData();
                        username = body.get('username')?.toString() || '';
                        password = body.get('password')?.toString() || '';
                    } catch (e) {}
                }

                const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
                const wantsJson = (request.headers.get('Accept') || '').includes('application/json') || contentType.includes('application/json');
                const ip = (request.headers.get('CF-Connecting-IP') || 'desconocida').slice(0, 64);
                const failKeys = [
                    (LOGIN_FAIL_USER_PREFIX + (username || 'anon').toLowerCase()).slice(0, 96),
                    (LOGIN_FAIL_IP_PREFIX + ip.replace(/[^0-9a-z.:[\]-]/gi, '')).slice(0, 96),
                ];

                // Rate-limit persistente: bloqueo tras N fallos (por usuario y por IP)
                const lockedMinutes = await loginLockMinutes(supabase, failKeys);
                if (lockedMinutes > 0) {
                    log.warn('auth', 'login blocked by rate limit', { user: username, ip, lockedMinutes });
                    const msg = `Demasiados intentos fallidos. Inténtalo de nuevo en ${lockedMinutes} minuto(s).`;
                    if (wantsJson) {
                        return new Response(JSON.stringify({ success: false, message: msg }), {
                            status: 429,
                            headers: { 'Content-Type': 'application/json', 'Retry-After': String(lockedMinutes * 60), ...corsHeaders }
                        });
                    }
                    return new Response(getLoginHtml(msg), { status: 429, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
                }

                const { data: rows } = await supabase
                    .from('app_config')
                    .select('key, value')
                    .in('key', ['dashboard_user', 'dashboard_pass']);

                const storedUser = rows?.find(r => r.key === 'dashboard_user')?.value;
                const storedPass = rows?.find(r => r.key === 'dashboard_pass')?.value;
                const cleanUser = typeof storedUser === 'string' ? storedUser.replace(/^"|"$/g, '') : '';
                const cleanPass = typeof storedPass === 'string' ? storedPass.replace(/^"|"$/g, '') : '';

                // Sin credenciales guardadas no hay login posible (antes, dos
                // cadenas vacías validaban). Comparaciones en tiempo constante.
                if (cleanUser && cleanPass) {
                    const secret = requireSessionSecret(env);
                    const userOk = timingSafeEqualStr(username, cleanUser);
                    const passOk = await verifyPassword(password, cleanPass, secret);

                    if (userOk && passOk) {
                        await clearLoginFailures(supabase, failKeys);
                        await supabase.from('app_config').update({ updated_at: new Date().toISOString() }).in('key', ['dashboard_user', 'dashboard_pass']);

                        // Auto-migración: si la contraseña seguía en claro, se guarda el hash
                        if (!cleanPass.startsWith(PASS_HASH_PREFIX)) {
                            const hashed = await hashPassword(password, secret);
                            await cfgSet(supabase, 'dashboard_pass', hashed, 'Hash HMAC-SHA256 con salt de la contraseña del dashboard (migrado desde valor en claro)');
                            log.info('auth', 'dashboard_pass migrado de claro a hash');
                        }

                        const { token, expiresAt } = await createSessionToken(username, secret);
                        // SameSite=None is required for cross-site cookie usage
                        const cookie = `session=${encodeURIComponent(username + ':' + token)}; HttpOnly; Secure; SameSite=None; Max-Age=${SESSION_TTL_SECONDS}; Path=/`;

                        if (wantsJson) {
                            return new Response(JSON.stringify({ success: true, token: `${username}:${token}`, expiresAt, message: 'Logged in successfully' }), {
                                status: 200,
                                headers: {
                                    'Content-Type': 'application/json',
                                    'Set-Cookie': cookie,
                                    ...corsHeaders
                                }
                            });
                        }

                        return new Response(null, { status: 302, headers: { 'Location': '/', 'Set-Cookie': cookie } });
                    }
                }

                // Fallo: contadores por usuario e IP + retardo para frenar fuerza bruta
                await Promise.all([
                    registerLoginFailure(supabase, failKeys[0], LOGIN_MAX_USER_FAILS),
                    registerLoginFailure(supabase, failKeys[1], LOGIN_MAX_IP_FAILS),
                ]);
                await sleep(LOGIN_FAIL_DELAY_MS);

                if (wantsJson) {
                    return new Response(JSON.stringify({ success: false, message: 'Usuario o contraseña incorrectos' }), {
                        status: 401,
                        headers: {
                            'Content-Type': 'application/json',
                            ...corsHeaders
                        }
                    });
                }

                return new Response(getLoginHtml('Usuario o contraseña incorrectos'), { status: 401, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
            }

            return new Response(getLoginHtml(''), { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
        }

        // --- Logout ---
        if (pathname === '/logout') {
            // Revocación global: cualquier token emitido antes de este instante
            // deja de valer (el resto de sesiones abiertas se cierran también).
            try {
                const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
                await cfgSet(supabase, SESSION_NOT_BEFORE_KEY, String(Math.floor(Date.now() / 1000)), 'Sesiones emitidas antes de esta fecha se consideran revocadas (logout)');
            } catch (e: any) {
                log.warn('auth', 'logout revocation failed', { error: e?.message });
            }
            const cookie = 'session=; HttpOnly; Secure; SameSite=None; Max-Age=0; Path=/';
            if (origin !== '*') {
                return new Response(JSON.stringify({ success: true }), {
                    status: 200,
                    headers: {
                        'Content-Type': 'application/json',
                        'Set-Cookie': cookie,
                        ...corsHeaders
                    }
                });
            }
            return new Response(null, { status: 302, headers: { 'Location': '/login', 'Set-Cookie': cookie } });
        }

        // --- Public endpoint to retrieve active weather alerts ---
        if (pathname === '/api/alerts') {
            try {
                const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
                const now = new Date().toISOString();
                const { data: alerts, error } = await supabase
                    .from('weather_alerts')
                    .select('*')
                    .gt('expires', now)
                    .order('sent', { ascending: false });

                if (error) {
                    return new Response(JSON.stringify({ success: false, message: error.message }), {
                        status: 500,
                        headers: {
                            'Content-Type': 'application/json',
                            ...corsHeaders
                        }
                    });
                }

                return new Response(JSON.stringify({ success: true, alerts }), {
                    headers: {
                        'Content-Type': 'application/json',
                        ...corsHeaders
                    }
                });
            } catch (err: any) {
                return new Response(JSON.stringify({ success: false, message: err.message }), {
                    status: 500,
                    headers: {
                        'Content-Type': 'application/json',
                        ...corsHeaders
                    }
                });
            }
        }

        // --- Session validation ---
        let sessionToken = '';

        // 1. Try to read from Authorization header
        const authHeader = request.headers.get('Authorization') || '';
        if (authHeader.startsWith('Bearer ')) {
            sessionToken = authHeader.substring(7);
        } else {
            // 2. Try to read from Cookie header
            const cookieHeader = request.headers.get('Cookie') || '';
            const sessionMatch = cookieHeader.match(/session=([^;]+)/);
            if (sessionMatch) {
                sessionToken = decodeURIComponent(sessionMatch[1]);
            }
        }

        let isAuthed = false;

        if (sessionToken) {
            try {
                const check = await verifySessionToken(sessionToken, env);
                isAuthed = check.ok;
                if (!check.ok) log.warn('auth', 'session rejected', { path: pathname, reason: check.reason });
            } catch (err: any) {
                log.error('auth', 'session validation error', { path: pathname, error: err?.message });
                isAuthed = false;
            }
        } else {
            if (pathname !== '/login' && pathname !== '/map-image.png' && !pathname.startsWith('/api/telegram')) {
                console.warn(`[Auth] No session token found in Cookie or Authorization header for ${pathname}`);
            }
        }

        const isPushRoute = pathname === '/api/push-public-key' || pathname === '/api/push-subscribe' || pathname === '/api/push-unsubscribe';

        // Nota: antes había aquí una lista `isTestRoute` que dejaba sin sesión
        // /test-cron, /test-notify-only, /test-summary y /test-telegram-summary
        // (cualquiera podía lanzar el cron real o enviar el resumen al canal de
        // Telegram). El panel pasa por el proxy admin-worker, que sí autentica
        // contra el Worker, así que ahora también exigen sesión.
        if (!isAuthed && pathname !== '/map-image.png' && pathname !== '/api/telegram-webhook' && !isPushRoute) {
            if (origin !== '*') {
                return new Response(JSON.stringify({ success: false, message: 'Unauthenticated' }), {
                    status: 401,
                    headers: {
                        'Content-Type': 'application/json',
                        ...corsHeaders
                    }
                });
            }
            return new Response(null, { status: 302, headers: { 'Location': '/login' } });
        }

        // --- Telegram Webhook ---
        if (pathname === '/api/telegram-webhook' && request.method === 'POST') {
            try {
                const update = await request.json();
                if (update.message && update.message.text && update.message.chat && update.message.chat.id) {
                    const text = update.message.text.trim();
                    const chatId = update.message.chat.id.toString();

                    if (text.startsWith('/start')) {
                        const parts = text.split(/\s+/);
                        if (parts.length < 2) {
                            await sendTelegramMessage(chatId, "¡Hola! Para vincular tu cuenta y recibir alertas automatizadas, envíame tu correo registrado escribiendo el comando:\n\n`/start tu_correo@gmail.com`", env);
                        } else {
                            const email = parts[1].toLowerCase();
                            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
                            const { data: user, error: qErr } = await supabase.from('users').select('email').eq('email', email).maybeSingle();

                            if (qErr || !user) {
                                await sendTelegramMessage(chatId, `❌ No he encontrado ninguna cuenta con el email *${email}*. Regístrate primero en la web.`, env);
                            } else {
                                const { error: uErr } = await supabase.from('users').update({ telegram_chat_id: chatId }).eq('email', email);
                                if (uErr) {
                                    await sendTelegramMessage(chatId, "❌ Hubo un error al vincular tu cuenta. Inténtalo de nuevo más tarde.", env);
                                } else {
                                    await sendTelegramMessage(chatId, "✅ ¡Cuenta vinculada con éxito! A partir de ahora recibirás aquí tus alertas y previsiones meteorológicas diarias.", env);
                                }
                            }
                        }
                    }
                }
                return new Response("OK", { status: 200 }); // Siempre devolver 200 en webhooks de Telegram
            } catch (err) {
                console.error("Webhook error: ", err);
                return new Response("OK", { status: 200 });
            }
        }

        // --- Protected routes ---
        if (pathname === '/') {
            return new Response(getDashboardHtml(), { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
        }

        if (pathname === '/test-email') {
            const alertId = url.searchParams.get('id');
            const email = url.searchParams.get('email') || "ochentainueve@gmail.com";
            if (!alertId) return new Response("Error: Missing id parameter", { status: 400 });
            const result = await sendTestEmail(alertId, email, env);
            return new Response(result.success ? "Success: Test email sent" : `Error: ${result.message}`);
        }

        if (pathname === '/test-push') {
            const email = url.searchParams.get('email');
            const alertId = url.searchParams.get('id');
            
            if (!email) {
                return new Response("Error: Missing email parameter", { status: 400 });
            }

            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

            // 1. Find user in public users table
            const { data: user, error: userError } = await supabase
                .from('users')
                .select('id')
                .eq('email', email)
                .maybeSingle();

            if (userError || !user) {
                return new Response(`Error: User not found for email ${email} (${userError?.message || ''})`, { status: 404 });
            }

            // 2. Fetch push subscriptions
            const { data: subscriptions, error: subError } = await supabase
                .from('push_subscriptions')
                .select('endpoint, p256dh, auth')
                .eq('user_id', user.id);

            if (subError) {
                return new Response(`Error fetching subscriptions: ${subError.message}`, { status: 500 });
            }

            if (!subscriptions || subscriptions.length === 0) {
                return new Response(`Error: No active PWA push subscriptions found for email ${email}. Register the device in the app settings first.`, { status: 400 });
            }

            // 3. Find alert
            let alert: any = null;
            if (alertId) {
                const { data: dbAlert } = await supabase
                    .from('weather_alerts')
                    .select('*')
                    .eq('aemet_id', alertId)
                    .maybeSingle();
                alert = dbAlert;
            }

            if (!alert) {
                // Get latest active alert from DB
                const now = new Date().toISOString();
                const { data: activeAlerts } = await supabase
                    .from('weather_alerts')
                    .select('*')
                    .gt('expires', now)
                    .order('severity', { ascending: false })
                    .limit(1);

                if (activeAlerts && activeAlerts.length > 0) {
                    alert = activeAlerts[0];
                }
            }

            // Fallback: Dummy test alert if none exists
            if (!alert) {
                alert = {
                    event: 'Simulación de Tormenta',
                    severity: 'Severe',
                    area_desc: 'Toda España (Simulada)',
                    expires: new Date(Date.now() + 3600000).toISOString()
                };
            }

            // 5. Send push notification
            const severityLabel: Record<string, string> = {
                Extreme: 'Nivel Rojo',
                Severe: 'Nivel Naranja',
                Moderate: 'Nivel Amarillo',
                Minor: 'Nivel Verde'
            };

            const severityEmoji: Record<string, string> = {
                Extreme: '🔴',
                Severe: '🟠',
                Moderate: '🟡',
                Minor: '🟢'
            };

            const label = severityLabel[alert.severity] || 'Aviso meteorológico';
            const emoji = severityEmoji[alert.severity] || '⚠️';
            const title = `🚨 Test: Alerta de ${alert.event}`;
            const body = `${emoji} ${label} en ${alert.area_desc}. Vigente hasta las ${new Date(alert.expires).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' })}.`;

            const payload = JSON.stringify({
                title,
                body,
                icon: '/icons/icon-192x192.png',
                badge: '/icons/icon-72x72.png',
                tag: 'test-alert',
                renotify: true,
                data: { url: '/' }
            });

            let successCount = 0;
            const expiredEndpoints: string[] = [];

            for (const sub of subscriptions) {
                const pushSubscription = {
                    endpoint: sub.endpoint,
                    keys: {
                        p256dh: sub.p256dh,
                        auth: sub.auth
                    }
                };

                try {
                    const pushMessage = {
                        data: {
                            title,
                            body,
                            icon: '/icons/icon-192x192.png',
                            badge: '/icons/icon-72x72.png',
                            tag: 'test-alert',
                            renotify: true,
                            data: { url: '/' }
                        }
                    };
                    const pushSub = {
                        endpoint: sub.endpoint,
                        expirationTime: null,
                        keys: { auth: sub.auth, p256dh: sub.p256dh }
                    };
                    const vapid = {
                        subject: 'mailto:' + env.GMAIL_USER,
                        publicKey: env.VAPID_PUBLIC_KEY,
                        privateKey: env.VAPID_PRIVATE_KEY
                    };

                    const { headers: pushHeaders, method: pushMethod, body: pushBody } = await buildPushPayload(pushMessage, pushSub, vapid);

                    const res = await fetch(sub.endpoint, { method: pushMethod, headers: pushHeaders, body: pushBody });

                    if (res.ok) {
                        successCount++;
                        console.log(`[TestPush] Push sent successfully to endpoint ${sub.endpoint.substring(0, 60)}...`);
                    } else {
                        console.error(`[TestPush] Server returned status ${res.status} for ${sub.endpoint.substring(0, 60)}...`);
                        if (res.status === 410 || res.status === 404) {
                            expiredEndpoints.push(sub.endpoint);
                        }
                    }
                } catch (pushErr: any) {
                    console.error(`[TestPush] Failed sending push to ${sub.endpoint.substring(0, 60)}...: Error: ${pushErr.message}`);
                }
            }

            // Cleanup expired
            if (expiredEndpoints.length > 0) {
                await supabase.from('push_subscriptions').delete().in('endpoint', expiredEndpoints);
            }

            return new Response(`Success: Sent ${successCount}/${subscriptions.length} test push notifications to ${email}`);
        }


        if (pathname === '/test-active-alerts') {
            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            const now = new Date().toISOString();
            const { data, error } = await supabase
                .from('weather_alerts')
                .select('id, aemet_id, severity, msg_type, area_desc, effective, expires')
                .gt('expires', now)
                .order('severity', { ascending: false });

            if (error) return new Response(`Error: ${error.message}`, { status: 500 });
            return new Response(JSON.stringify(data, null, 2), { headers: { 'Content-Type': 'application/json' } });
        }

        if (pathname === '/test-info') {
            const alertId = url.searchParams.get('id');
            if (!alertId) return new Response("Error: Missing id parameter", { status: 400 });
            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            let { data, error } = await supabase.from('weather_alerts').select('*').eq('aemet_id', alertId).single();
            if (error || !data) {
                const { data: data2, error: error2 } = await supabase.from('weather_alerts').select('*').eq('id', alertId).single();
                data = data2; error = error2;
            }
            if (error || !data) return new Response(`Error: Alert ${alertId} not found`, { status: 404 });
            return new Response(JSON.stringify(data, null, 2), { headers: { 'Content-Type': 'application/json' } });
        }

        if (pathname === '/test-push-notification') {
            const userId = url.searchParams.get('userId');
            const alertId = url.searchParams.get('alertId');
            if (!userId || !alertId) return new Response("Error: Missing userId or alertId", { status: 400 });

            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            let { data: alert } = await supabase.from('weather_alerts').select('*').eq('aemet_id', alertId).single();
            if (!alert) {
                const { data: alert2 } = await supabase.from('weather_alerts').select('*').eq('id', alertId).single();
                alert = alert2;
            }
            if (!alert) return new Response(`Error: Alert ${alertId} not found`, { status: 404 });

            const { data: subscriptions } = await supabase.from('push_subscriptions').select('endpoint, p256dh, auth').eq('user_id', userId);
            if (!subscriptions || subscriptions.length === 0) return new Response(`Error: No push subscriptions found for user ${userId}`, { status: 404 });

            const severityLabel: Record<string, string> = {
                Extreme: 'Nivel Rojo', Severe: 'Nivel Naranja', Moderate: 'Nivel Amarillo', Minor: 'Nivel Verde'
            };
            const severityEmoji: Record<string, string> = {
                Extreme: '🔴', Severe: '🟠', Moderate: '🟡', Minor: '🟢'
            };
            const label = severityLabel[alert.severity] || 'Aviso meteorológico';
            const emoji = severityEmoji[alert.severity] || '🔔';
            const title = `${emoji} MeteoAlerta España`;
            const body = `${label}: ${alert.event} en ${alert.area_desc}`;

            let successCount = 0;
            const pushMessage = {
                data: {
                    title, body, icon: '/icons/icon-192x192.png', badge: '/icons/icon-72x72.png', url: 'https://alertasmeteo.vercel.app/'
                }
            };
            const vapid = {
                subject: 'mailto:' + (env.GMAIL_USER || 'admin@localhost'), publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY
            };

            for (const sub of subscriptions) {
                const pushSub = {
                    endpoint: sub.endpoint, expirationTime: null, keys: { auth: sub.auth, p256dh: sub.p256dh }
                };
                try {
                    const { headers: pushHeaders, method: pushMethod, body: pushBody } = await buildPushPayload(pushMessage, pushSub, vapid);
                    const res = await fetch(sub.endpoint, { method: pushMethod, headers: pushHeaders, body: pushBody });
                    if (res.ok) successCount++;
                } catch (e) {}
            }
            return new Response(`Exito: Se enviaron ${successCount}/${subscriptions.length} notificaciones push al dispositivo del usuario.`, { status: 200 });
        }

        /* 
        if (pathname === '/test-whatsapp') {
            const alertId = url.searchParams.get('id');
            const phone = url.searchParams.get('phone') || "630459167";
            if (!alertId) return new Response("Error: Missing id parameter", { status: 400 });
            const result = await sendTestWhatsApp(alertId, phone, env);
            return new Response(result.success ? "Success: WhatsApp sent" : `Error: ${result.message}`);
        }

        if (pathname === '/test-full-prediction-wa') {
            const phone = url.searchParams.get('phone') || "630459167";
            const result = await sendIntegratedWhatsAppPrediction(phone, env);
            return new Response(result.success ? "Success: Integrated WhatsApp sent" : `Error: ${result.message}`);
        }
        */

        if (pathname === '/test-cron') {
            // Use waitUntil so the response returns immediately and the Worker keeps processing in background
            ctx.waitUntil(handleAlerts(env).catch((e: any) => log.error('cron', 'manual test-cron failed', { error: e?.message || String(e) })));
            return new Response("Processing started in background. Check /logs in ~30s for results.");
        }

        // Test endpoint: send notifications for alerts already in DB (no AEMET download needed)
        if (pathname === '/test-notify-only') {
            // Return response IMMEDIATELY before any async work so the Worker doesn't time out
            ctx.waitUntil((async () => {
                try {
                    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
                    const { data: alerts } = await supabase.from('weather_alerts').select('*');
                    if (!alerts || alerts.length === 0) {
                        console.log('[test-notify-only] No alerts in DB.');
                        return;
                    }
                    console.log(`[test-notify-only] Sending notifications for ${alerts.length} alerts...`);
                    await sendUserNotifications(alerts, env);
                    console.log('[test-notify-only] Done.');
                } catch (e: any) {
                    console.error('[test-notify-only] Error:', e.message);
                }
            })());
            return new Response('Processing started in background. Check /logs in ~30s.');
        }


        if (pathname === '/test-summary') {
            const result = await sendDailySummary(env);
            return new Response(result.success ? "Success: Summary sent" : `Error: ${result.message}`);
        }

        if (pathname === '/test-telegram-summary') {
            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            const { data: finalAlerts, error } = await supabase.from('alerts').select('*');
            if (error || !finalAlerts) return new Response(`Error fetching alerts: ${error?.message}`, { status: 500 });
            
            const { data: config } = await supabase.from('app_config').select('key, value').in('key', ['telegram_summary_levels']);
            let targetLevels = ['orange', 'red'];
            if (config) {
                const levelsConf = config.find(c => c.key === 'telegram_summary_levels');
                if (levelsConf && levelsConf.value) {
                    try { targetLevels = JSON.parse(levelsConf.value); } catch(e) {}
                }
            }
            
            await sendTelegramSummary(finalAlerts, env, targetLevels);
            return new Response("Success: Test Telegram Summary sent");
        }

        if (pathname === '/test-daily-forecast-telegram') {
            const result = await sendDailyForecastsToAll(env, 'telegram');
            if (result.success) {
                // We don't update last_daily_sent_date here so it doesn't block the real cron
                return new Response(`Success: Telegram daily forecast sent to ${result.count} users.`);
            }
            return new Response(`Error: ${result.message}`, { status: 500 });
        }

        if (pathname === '/test-daily-forecast') {
            const result = await sendDailyForecastsToAll(env, 'all');
            if (result.success) {
                // If manual trigger, we optionally update the date so it doesn't run again today
                const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
                const madridFmt = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric' });
                const currentDateStr = madridFmt.format(new Date());
                await supabase.from('app_config').upsert({ key: 'last_daily_sent_date', value: currentDateStr }, { onConflict: 'key' });
                return new Response(`Success: Daily forecast sent to ${result.count} users.`);
            }
            return new Response(`Error: ${result.message}`, { status: 500 });
        }

        if (pathname === '/test-map') {
            const email = url.searchParams.get('email') || "ochentainueve@gmail.com";
            const result = await sendTestMapEmail(email, url.origin, env);
            return new Response(result.success ? "Success: Map email sent" : `Error: ${result.message}`);
        }

        if (pathname === '/test-twitter') {
            try {
                const result = await getTwitterPredictionText(env, url.origin);
                if (!result.success || !result.text) {
                    throw new Error(result.message || "Failed to generate prediction text");
                }

                // Route 1: Make.com webhook (preferred free option)
                if (env.TWEET_WEBHOOK_URL) {
                    const makeResult = await postTweetViaWebhook(result.text, env.TWEET_WEBHOOK_URL);
                    if (makeResult.success) {
                        return new Response(JSON.stringify({ success: true, text: result.text, via: 'webhook' }), { headers: { 'Content-Type': 'application/json', ...corsHeaders } });
                    } else {
                        return new Response(JSON.stringify({ success: false, message: `Webhook error: ${makeResult.error}` }), { status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders } });
                    }
                }

                // Route 2: Direct Twitter API (requires paid plan)
                if (env.TWITTER_API_KEY && env.TWITTER_API_SECRET && env.TWITTER_ACCESS_TOKEN && env.TWITTER_ACCESS_SECRET) {
                    const postResult = await postTweetToX(result.text, env);
                    if (postResult.success) {
                        return new Response(JSON.stringify({ success: true, text: result.text, via: 'direct', tweetId: postResult.tweetId }), { headers: { 'Content-Type': 'application/json', ...corsHeaders } });
                    } else {
                        return new Response(JSON.stringify({ success: false, message: `Failed to post tweet: ${postResult.error}` }), { status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders } });
                    }
                }

                // Route 3: No credentials configured - return text only
                return new Response(JSON.stringify({ success: true, text: result.text, via: 'none', message: 'No posting credentials configured. Set TWEET_WEBHOOK_URL to enable auto-posting.' }), { headers: { 'Content-Type': 'application/json', ...corsHeaders } });

            } catch (err: any) {
                return new Response(JSON.stringify({ success: false, message: err.message }), { status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders } });
            }
        }

        if (pathname === '/test-twitter-debug') {
            const apiKey = env.TWITTER_API_KEY || '';
            const apiSecret = env.TWITTER_API_SECRET || '';
            const accessToken = env.TWITTER_ACCESS_TOKEN || '';
            const accessSecret = env.TWITTER_ACCESS_SECRET || '';
            const authHeader = await buildOAuthHeader('POST', 'https://api.twitter.com/2/tweets', apiKey, apiSecret, accessToken, accessSecret);
            return new Response(JSON.stringify({
                TWITTER_API_KEY: { len: apiKey.length, preview: apiKey.slice(0,4)+'...'+apiKey.slice(-4) },
                TWITTER_API_SECRET: { len: apiSecret.length, preview: apiSecret.slice(0,4)+'...'+apiSecret.slice(-4) },
                TWITTER_ACCESS_TOKEN: { len: accessToken.length, preview: accessToken.slice(0,8)+'...'+accessToken.slice(-4) },
                TWITTER_ACCESS_SECRET: { len: accessSecret.length, preview: accessSecret.slice(0,4)+'...'+accessSecret.slice(-4) },
                authHeader
            }, null, 2), { headers: { 'Content-Type': 'application/json', ...corsHeaders } });
        }

        if (pathname === '/test-national-prediction') {
            try {
                const text = await fetchAemetFullPrediction(env);
                return new Response(JSON.stringify({ success: true, text }), { headers: { 'Content-Type': 'application/json' } });
            } catch (err: any) {
                return new Response(JSON.stringify({ success: false, message: err.message }), { status: 500, headers: { 'Content-Type': 'application/json' } });
            }
        }

        if (pathname === '/test-image') {
            const mapUrl = await getActiveAlertsMapUrl(env);
            return new Response(JSON.stringify({ success: true, url: mapUrl }), { headers: { 'Content-Type': 'application/json' } });
        }

        if (pathname === '/map-image.png') {
            try {
                const mapUrl = await getActiveAlertsMapUrl(env);
                const imageResponse = await fetch(mapUrl);

                if (!imageResponse.ok) {
                    return new Response(`Error fetching map image: ${imageResponse.status} ${imageResponse.statusText}`, { status: 500 });
                }

                const imageBuffer = await imageResponse.arrayBuffer();
                return new Response(imageBuffer, {
                    headers: {
                        'Content-Type': 'image/png',
                        'Cache-Control': 'public, max-age=300'
                    }
                });
            } catch (err: any) {
                return new Response(`Proxy error: ${err.message}`, { status: 500 });
            }
        }


        if (pathname === '/api/config') {
            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            const { data: config, error } = await supabase.from('app_config').select('key, value');
            if (error) return new Response(JSON.stringify({ success: false, message: error.message }), { headers: { 'Content-Type': 'application/json' } });

            const configObj = Object.fromEntries(config.map(r => [r.key, r.value]));
            return new Response(JSON.stringify({ success: true, config: configObj }), { headers: { 'Content-Type': 'application/json' } });
        }

        if (pathname === '/api/save-config' && request.method === 'POST') {
            const body = await request.json();
            const { key, value } = body;
            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

            const { error } = await supabase.from('app_config').upsert({ key, value }, { onConflict: 'key' });

            if (!error && key === 'daily_forecast_time') {
                // Clear last_daily_sent_id to allow immediate re-trigger if the new time is now/past
                await supabase.from('app_config').update({ value: '' }).eq('key', 'last_daily_sent_id');
            }

            if (error) return new Response(JSON.stringify({ success: false, message: error.message }), { headers: { 'Content-Type': 'application/json' } });
            return new Response(JSON.stringify({ success: true }), { headers: { 'Content-Type': 'application/json' } });
        }

        if (pathname === '/api/postal-codes') {
            const page = parseInt(url.searchParams.get('page') || '0', 10);
            const pageSize = 1000;
            const from = page * pageSize;
            const to = from + pageSize - 1;

            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            const { data: mappings, error } = await supabase.from('postal_code_mapping').select('*').order('postal_code').range(from, to);
            
            if (error) return new Response(JSON.stringify({ success: false, message: error.message }), { headers: { 'Content-Type': 'application/json' } });
            
            return new Response(JSON.stringify({ success: true, mappings }), { headers: { 'Content-Type': 'application/json' } });
        }

        if (pathname === '/api/save-postal-code' && request.method === 'POST') {
            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            try {
                const body: any = await request.json();
                const { postal_code, aemet_zone_name, province, old_postal_code } = body;
                if (!postal_code || !aemet_zone_name || !province) {
                    return new Response(JSON.stringify({ success: false, message: "Faltan campos requeridos" }), { headers: { 'Content-Type': 'application/json' } });
                }
                
                if (old_postal_code && old_postal_code !== postal_code) {
                    await supabase.from('postal_code_mapping').delete().eq('postal_code', old_postal_code);
                }

                const { error } = await supabase.from('postal_code_mapping').upsert({ postal_code, aemet_zone_name, province }, { onConflict: 'postal_code' });
                if (error) throw error;
                return new Response(JSON.stringify({ success: true }), { headers: { 'Content-Type': 'application/json' } });
            } catch (err: any) {
                return new Response(JSON.stringify({ success: false, message: err.message }), { headers: { 'Content-Type': 'application/json' } });
            }
        }

        if (pathname === '/api/delete-postal-code' && request.method === 'POST') {
            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            try {
                const body: any = await request.json();
                const { postal_code } = body;
                if (!postal_code) return new Response(JSON.stringify({ success: false, message: "Código postal requerido" }), { headers: { 'Content-Type': 'application/json' } });
                
                const { error } = await supabase.from('postal_code_mapping').delete().eq('postal_code', postal_code);
                if (error) throw error;
                return new Response(JSON.stringify({ success: true }), { headers: { 'Content-Type': 'application/json' } });
            } catch (err: any) {
                return new Response(JSON.stringify({ success: false, message: err.message }), { headers: { 'Content-Type': 'application/json' } });
            }
        }

        if (pathname === '/api/users') {
            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            const { data: users, error } = await supabase.from('users').select('id, email, phone, daily_forecast').order('email');
            if (error) return new Response(JSON.stringify({ success: false, message: error.message }), { headers: { 'Content-Type': 'application/json' } });
            return new Response(JSON.stringify({ success: true, users }), { headers: { 'Content-Type': 'application/json' } });
        }

        if (pathname === '/api/users-extended') {
            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            const { data: users, error } = await supabase.from('users').select('id, email, name, phone, postal_code, telegram_chat_id, daily_forecast, created_at').order('created_at', { ascending: false });
            if (error) return new Response(JSON.stringify({ success: false, message: error.message }), { headers: { 'Content-Type': 'application/json' } });
            
            const stats = { total: 0, telegram: 0, daily: 0, email: 0 };
            for (const u of users || []) {
                stats.total++;
                if (u.telegram_chat_id) stats.telegram++;
                if (u.daily_forecast) stats.daily++;
                if (u.email) stats.email++;
            }
            return new Response(JSON.stringify({ success: true, stats, users }), { headers: { 'Content-Type': 'application/json' } });
        }

        if (pathname === '/api/recent-alerts') {
            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            const { data: alerts, error } = await supabase
                .from('weather_alerts')
                .select('id, aemet_id, event, severity, area_desc, created_at')
                .order('created_at', { ascending: false })
                .limit(30);
            if (error) return new Response(JSON.stringify({ success: false, message: error.message }), { headers: { 'Content-Type': 'application/json' } });
            return new Response(JSON.stringify({ success: true, alerts }), { headers: { 'Content-Type': 'application/json' } });
        }

        if (pathname === '/api/notification-logs') {
            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            const userFilter = url.searchParams.get('user_id');
            const typeFilter = url.searchParams.get('type');
            const dateFrom   = url.searchParams.get('from');
            const dateTo     = url.searchParams.get('to');
            const limitParam = Math.min(parseInt(url.searchParams.get('limit') || '100'), 500);

            let query = (supabase as any)
                .from('notification_logs')
                .select('id, type, recipient, alert_id, user_id, created_at, users!notification_logs_user_id_fkey(email, name)')
                .order('created_at', { ascending: false })
                .limit(limitParam);

            if (userFilter) query = query.eq('user_id', userFilter);
            if (typeFilter) query = query.eq('type', typeFilter);
            if (dateFrom)   query = query.gte('created_at', dateFrom);
            if (dateTo)     query = query.lte('created_at', dateTo);

            const { data: logsData, error: logsError } = await query;
            if (logsError) return new Response(JSON.stringify({ success: false, message: logsError.message }), {
                headers: { 'Content-Type': 'application/json', ...corsHeaders }
            });

            const stats = { email: 0, telegram: 0, push: 0, total: 0 };
            for (const row of logsData || []) {
                stats.total++;
                if (row.type === 'email')    stats.email++;
                if (row.type === 'telegram') stats.telegram++;
                if (row.type === 'push')     stats.push++;
            }
            return new Response(JSON.stringify({ success: true, stats, logs: logsData }), {
                headers: { 'Content-Type': 'application/json', ...corsHeaders }
            });
        }

        if (pathname === '/api/weather-alerts') {
            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            const url2 = new URL(request.url);
            const severityFilter = url2.searchParams.get('severity') || '';
            const areaFilter     = url2.searchParams.get('area')     || '';
            const eventFilter    = url2.searchParams.get('event')    || '';
            const dateFrom2      = url2.searchParams.get('from')     || '';
            const dateTo2        = url2.searchParams.get('to')       || '';
            const limitStr2      = url2.searchParams.get('limit')    || '100';
            const limitN2        = Math.min(parseInt(limitStr2, 10) || 100, 500);
            const activeOnly     = url2.searchParams.get('active') !== 'false';

            let q = supabase
                .from('weather_alerts')
                .select('id,aemet_id,event,severity,area_desc,effective,expires,headline,description,instruction,status,msg_type,created_at')
                .order('created_at', { ascending: false })
                .limit(limitN2);

            if (severityFilter) q = q.eq('severity', severityFilter);
            if (areaFilter)     q = q.ilike('area_desc', `%${areaFilter}%`);
            if (eventFilter)    q = q.ilike('event', `%${eventFilter}%`);
            if (dateFrom2)      q = q.gte('created_at', dateFrom2);
            if (dateTo2)        q = q.lte('created_at', dateTo2);
            if (activeOnly)     q = q.gte('expires', new Date().toISOString());

            const { data: alertsData, error: alertsErr } = await q;
            if (alertsErr) return new Response(JSON.stringify({ success: false, message: alertsErr.message }), {
                headers: { 'Content-Type': 'application/json', ...corsHeaders }
            });

            const stats = { extreme: 0, severe: 0, moderate: 0, minor: 0, total: 0 };
            for (const row of alertsData || []) {
                stats.total++;
                const sv = (row.severity || '').toLowerCase();
                if (sv === 'extreme')  stats.extreme++;
                else if (sv === 'severe')   stats.severe++;
                else if (sv === 'moderate') stats.moderate++;
                else if (sv === 'minor')    stats.minor++;
            }
            return new Response(JSON.stringify({ success: true, stats, alerts: alertsData }), {
                headers: { 'Content-Type': 'application/json', ...corsHeaders }
            });
        }

        if (pathname === '/postal-codes') {
            return new Response(postalCodesPageHtml, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
        }

        if (pathname === '/users') {
            return new Response(usersPageHtml, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
        }

        if (pathname === '/alerts') {
            return new Response(alertsPageHtml, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
        }

        if (pathname === '/logs') {
            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            const { data: usersForLogs } = await supabase.from('users').select('id, email, name').order('email');

            const usersOpts = (usersForLogs || []).map((u: any) =>
                `<option value="${u.id}">${u.email}${u.name ? ' (' + u.name + ')' : ''}</option>`
            ).join('');
            const logsPageHtml = buildLogsPageHtml(usersOpts);
            return new Response(logsPageHtml, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
        }

        if (pathname === '/api/update-user-subscription' && request.method === 'POST') {

            const body = await request.json();
            const { email, daily_forecast } = body;
            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            const { error } = await supabase.from('users').update({ daily_forecast }).eq('email', email);
            if (error) return new Response(JSON.stringify({ success: false, message: error.message }), { headers: { 'Content-Type': 'application/json' } });
            return new Response(JSON.stringify({ success: true }), { headers: { 'Content-Type': 'application/json' } });
        }

        // --- Push Notifications: Public Key ---
        if (pathname === '/api/push-public-key' && request.method === 'GET') {
            return new Response(JSON.stringify({ publicKey: env.VAPID_PUBLIC_KEY }), {
                headers: { 'Content-Type': 'application/json', ...corsHeaders }
            });
        }

        // --- Push Notifications: Subscribe ---
        if (pathname === '/api/push-subscribe' && request.method === 'POST') {
            try {
                const body: any = await request.json();
                const { endpoint, p256dh, auth, user_id } = body;
                if (!endpoint || !p256dh || !auth || !user_id) {
                    return new Response(JSON.stringify({ success: false, message: 'Missing fields' }), {
                        status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders }
                    });
                }
                const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
                const { error } = await supabase
                    .from('push_subscriptions')
                    .upsert({ user_id, endpoint, p256dh, auth }, { onConflict: 'endpoint' });
                if (error) {
                    console.error('[Push] Error saving subscription:', error.message);
                    return new Response(JSON.stringify({ success: false, message: error.message }), {
                        status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders }
                    });
                }
                console.log(`[Push] Subscription saved for user ${user_id}`);
                return new Response(JSON.stringify({ success: true }), {
                    headers: { 'Content-Type': 'application/json', ...corsHeaders }
                });
            } catch (e: any) {
                return new Response(JSON.stringify({ success: false, message: e.message }), {
                    status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders }
                });
            }
        }

        // --- Push Notifications: Unsubscribe ---
        if (pathname === '/api/push-unsubscribe' && request.method === 'POST') {
            try {
                const body: any = await request.json();
                const { endpoint } = body;
                if (!endpoint) {
                    return new Response(JSON.stringify({ success: false, message: 'Missing endpoint' }), {
                        status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders }
                    });
                }
                const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
                const { error } = await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint);
                if (error) {
                    return new Response(JSON.stringify({ success: false, message: error.message }), {
                        status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders }
                    });
                }
                return new Response(JSON.stringify({ success: true }), {
                    headers: { 'Content-Type': 'application/json', ...corsHeaders }
                });
            } catch (e: any) {
                return new Response(JSON.stringify({ success: false, message: e.message }), {
                    status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders }
                });
            }
        }

        return new Response(getDashboardHtml(), { headers: { 'Content-Type': 'text/html; charset=utf-8' } });

    }
};

async function handleAlerts(env: Env) {
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

    log.info('alerts', 'check started', { telegram: Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) });

    try {
        // 1. Get the latest alerts URL from AEMET (with retry support)
        const aemetUrl = `https://opendata.aemet.es/opendata/api/avisos_cap/ultimoelaborado/area/esp`;
        const response = await fetchWithRetry(aemetUrl, {
            headers: { 'api_key': env.AEMET_API_KEY }
        }, env);

        if (!response.ok) {
            throw new Error(`AEMET API error: ${response.statusText}`);
        }

        const data: any = await response.json();
        if (data.estado !== 200) {
            throw new Error(`AEMET API returned status ${data.estado}: ${data.descripcion}`);
        }

        // 2. Fetch the actual data (TAR file with XMLs) (with retry support)
        const actualDataResponse = await fetchWithRetry(data.datos, {}, env);
        if (!actualDataResponse.ok) {
            throw new Error(`Failed to fetch final data: ${actualDataResponse.statusText}`);
        }

        // Since the result is a TAR file, we treat it as text and "fish out" the XML tags.
        // This is much faster and lighter for a Worker than a full TAR library.
        const rawText = await actualDataResponse.text();
        console.log("Processing AEMET raw data...");

        // Find all <info> blocks in the TAR file
        const infoBlocks = rawText.match(/<info>[\s\S]*?<\/info>/g) || [];

        if (infoBlocks.length === 0) {
            console.log("No alerts found in the AEMET response.");
            return;
        }

        const now = new Date().toISOString();

        const alertsToUpsert = infoBlocks.map((block, index) => {
            const getTagValue = (tag: string) => {
                const match = block.match(new RegExp(`<${tag}>([^<]+)<\/${tag}>`));
                return match ? match[1].trim() : null;
            };

            const event = getTagValue('event');
            const effective = getTagValue('effective');
            const areaDesc = getTagValue('areaDesc');

            const language = getTagValue('language') || 'es-ES';

            const severity = getTagValue('severity');
            const expires = getTagValue('expires');

            // Extraer TODOS los polígonos del área
            // El formato de AEMET es <polygon>lat,lon lat,lon ...</polygon>
            // Pueden existir múltiples etiquetas <polygon> para una sola alerta
            const polygonsMatch = block.match(/<polygon>([\s\S]*?)<\/polygon>/g);
            const allPolygons = polygonsMatch ? polygonsMatch.map(p => p.replace(/<\/?polygon>/g, '').trim()) : [];
            const rawPolygon = allPolygons.length > 0 ? allPolygons[0] : null;

            if (!event) return null;

            // Unique ID: event, severity, area and expires.
            const aemet_id = `alert-${event}-${severity}-${areaDesc}-${expires}`.replace(/\s+/g, '-');

            return {
                aemet_id,
                sent: new Date().toISOString(),
                status: 'Actual',
                msg_type: 'Alert',
                event: event,
                severity: severity,
                effective: effective,
                expires: expires,
                headline: getTagValue('headline'),
                description: getTagValue('description'),
                instruction: getTagValue('instruction'),
                area_desc: areaDesc,
                raw_json: {
                    extracted: true,
                    block_index: index,
                    language,
                    polygon: rawPolygon,
                    polygons: allPolygons
                }
            };
        }).filter((alert): alert is any => {
            if (!alert) return false;

            // Filter out already expired alerts to avoid duplicate notifications
            // if they were already deleted from the DB in a previous run.
            if (alert.expires && new Date(alert.expires).getTime() <= new Date(now).getTime()) return false;

            // Filter by language: only Spanish as requested
            if (alert.raw_json.language !== 'es-ES') return false;

            const severity = alert.severity?.toLowerCase();
            // Moderate = Yellow, Severe = Orange, Extreme = Red
            const isCorrectSeverity = severity === 'moderate' || severity === 'severe' || severity === 'extreme';
            if (!isCorrectSeverity) return false;

            return true;
        });

        // Deduplicate alerts by aemet_id before upserting to avoid Supabase error:
        // "ON CONFLICT DO UPDATE command cannot affect row a second time"
        const uniqueAlertsMap = new Map();
        alertsToUpsert.forEach(alert => {
            uniqueAlertsMap.set(alert.aemet_id, alert);
        });

        const finalAlerts = Array.from(uniqueAlertsMap.values());

        if (finalAlerts.length === 0) {
            console.log("No valid alerts (Moderate/Severe/Extreme) found in this batch.");
            // We still proceed to cleanup expired alerts and check for notifications,
            // but there's nothing to upsert or send emails for.
        }

        // 3.5 Identify NEW alerts (those not yet in Supabase) to avoid duplicate emails
        const { data: existingAlerts } = await supabase
            .from('weather_alerts')
            .select('aemet_id')
            .in('aemet_id', finalAlerts.map(a => a.aemet_id));

        const existingIds = new Set(existingAlerts?.map(a => a.aemet_id) || []);
        const newAlerts = finalAlerts.filter(a => !existingIds.has(a.aemet_id));

        log.info('alerts', 'batch processed', { active: finalAlerts.length, new: newAlerts.length });

        // 4. Save/Update everything in Supabase
        const { error } = await supabase
            .from('weather_alerts')
            .upsert(finalAlerts, { onConflict: 'aemet_id' });

        if (error) {
            console.error("Error upserting alerts to Supabase:", error.message);
        } else {
            console.log(`Successfully upserted ${finalAlerts.length} alerts.`);
        }

        // 5. Cleanup expired alerts
        const { error: deleteError } = await supabase
            .from('weather_alerts')
            .delete()
            .lt('expires', now);

        if (deleteError) {
            console.error("Error cleaning up expired alerts:", deleteError.message);
        } else {
            console.log("Expired alerts cleaned up.");
        }

        // 6. Send Notifications
        const nowMadrid = new Date();
        const madridHour = parseInt(new Intl.DateTimeFormat('es-ES', {
            timeZone: 'Europe/Madrid',
            hour: 'numeric',
            hour12: false
        }).format(nowMadrid));

        const madridMinute = parseInt(new Intl.DateTimeFormat('es-ES', {
            timeZone: 'Europe/Madrid',
            minute: 'numeric'
        }).format(nowMadrid));

        console.log(`Madrid Time: ${madridHour}:${madridMinute}`);

        // Telegram: Envío en horas específicas configuradas
        const { data: tgConfig } = await supabase
            .from('app_config')
            .select('key, value')
            .in('key', ['telegram_summary_hours', 'telegram_summary_levels']);

        let targetHours = [9, 17]; // Por defecto 9 y 17
        let targetLevels = ['orange', 'red']; // Por defecto Naranja y Rojo

        if (tgConfig) {
            const hoursConf = tgConfig.find(c => c.key === 'telegram_summary_hours');
            if (hoursConf && hoursConf.value) {
                try { targetHours = JSON.parse(hoursConf.value); } catch(e) {}
            }
            const levelsConf = tgConfig.find(c => c.key === 'telegram_summary_levels');
            if (levelsConf && levelsConf.value) {
                try { targetLevels = JSON.parse(levelsConf.value); } catch(e) {}
            }
        }

        if (targetHours.includes(madridHour) && finalAlerts.length > 0) {
            const { data: configData, error: configError } = await supabase
                .from('app_config')
                .select('value')
                .eq('key', 'last_telegram_report_time')
                .single();

            let lastReportTimeMs = 0;
            if (!configError && configData && configData.value) {
                // Al ser JSONB en Supabase, extraemos el string y removemos comillas internas si fuesen devueltas
                const valStr = typeof configData.value === 'string' ? configData.value : String(configData.value);
                const cleanDateStr = valStr.replace(/^"(.*)"$/, '$1');

                const parsedDate = new Date(cleanDateStr);
                if (!isNaN(parsedDate.getTime())) {
                    lastReportTimeMs = parsedDate.getTime();
                }
            }

            const nowMs = nowMadrid.getTime();
            const oneHourMs = 60 * 60 * 1000; // 1 hora exacta en ms

            // Verificamos si pasó al menos 1 hora desde el último reporte o es la primera vez
            if (lastReportTimeMs === 0 || nowMs - lastReportTimeMs >= oneHourMs) {
                console.log(`Sending scheduled Telegram summary...`);
                await sendTelegramSummary(finalAlerts, env, targetLevels);

                // Redondear la hora de ejecución actual a los minutos en punto (ej. 16:04 -> 16:00)
                const roundedTime = new Date(nowMadrid);
                roundedTime.setUTCMinutes(0, 0, 0);

                await supabase
                    .from('app_config')
                    .upsert({
                        key: 'last_telegram_report_time',
                        // Para evitar conflictos con JSONB insertamos la fecha wrapped en JSON
                        value: JSON.stringify(roundedTime.toISOString()),
                        description: 'Hora del último reporte enviado a Telegram (UTC redondeado a la hora)'
                    }, { onConflict: 'key' });

                console.log(`Updated last_telegram_report_time to ${roundedTime.toISOString()}`);
            } else {
                console.log(`Telegram summary skipped: Less than 1 hour has passed since the last report.`);
            }
        }

        // Notifications: Every time a NEW alert is detected
        if (newAlerts.length > 0) {
            console.log(`Sending notifications for ${newAlerts.length} new alerts...`);
            await sendUserNotifications(newAlerts, env);
        }

        // Daily Summary: Una vez al día después de las 22:00 Madrid
        if (madridHour >= 22) {
            const todayStr = nowMadrid.toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' }); // YYYY-MM-DD

            const { data: configData } = await supabase
                .from('app_config')
                .select('value')
                .eq('key', 'last_daily_summary_date')
                .single();

            const lastDate = configData?.value ? (typeof configData.value === 'string' ? configData.value.replace(/^"(.*)"$/, '$1') : String(configData.value)) : '';

            if (lastDate !== todayStr) {
                console.log(`[Schedule] Sending daily summary report for ${todayStr}...`);
                // Solo marcamos como enviado si el envío tuvo éxito: si falla,
                // el contador de fallos avisa (Telegram/email) y el siguiente
                // cron vuelve a intentarlo (el flag no se escribe).
                let summaryOk = false;
                let summaryError = '';
                try {
                    const res = await sendDailySummary(env);
                    summaryOk = !!res?.success;
                    if (!summaryOk) summaryError = res?.message || 'sendDailySummary devolvió success=false';
                } catch (e: any) {
                    summaryError = e?.message || String(e);
                }

                await recordCronResult(supabase, env, {
                    scope: 'daily-summary',
                    counterKey: DAILY_SUMMARY_FAILS_KEY,
                    ok: summaryOk,
                    error: summaryOk ? undefined : summaryError,
                });

                if (summaryOk) {
                    await supabase
                        .from('app_config')
                        .upsert({
                            key: 'last_daily_summary_date',
                            value: JSON.stringify(todayStr),
                            description: 'Fecha del último resumen diario enviado (YYYY-MM-DD)'
                        }, { onConflict: 'key' });

                    console.log(`Updated last_daily_summary_date to ${todayStr}`);
                } else {
                    console.warn(`Daily summary for ${todayStr} FAILED — not marked as sent, will retry.`);
                }
            } else {
                console.log(`Daily summary for ${todayStr} already sent.`);
            }
        }
    } catch (err: any) {
        // Re-lanzamos para que el runner del cron registre el fallo, incremente
        // el contador y avise (Telegram/email) si se repite; el lock se libera igual.
        log.error('alerts', 'processing failed', { error: err?.message || String(err) });
        throw err;
    }
}

async function sendTelegramSummary(alerts: any[], env: Env, targetLevels: string[] = ['orange', 'red']) {
    const severityMap: Record<string, string> = {
        'Extreme': 'red',
        'Severe': 'orange',
        'Moderate': 'yellow',
        'Minor': 'green'
    };

    const filteredAlerts = alerts.filter(a => {
        const c = severityMap[a.severity || 'Moderate'] || 'yellow';
        return targetLevels.includes(c);
    });

    const total = filteredAlerts.length;
    if (total === 0) return;

    // Grouping logic: Severity -> Event -> List of areas
    const groups: Record<string, Record<string, any[]>> = {};

    filteredAlerts.forEach(alert => {
        const severity = alert.severity || 'Moderate';
        const event = alert.event || 'Aviso';

        if (!groups[severity]) groups[severity] = {};
        if (!groups[severity][event]) groups[severity][event] = [];

        groups[severity][event].push(alert);
    });

    // Define priority for sorting severities: Red, Orange, Yellow
    const severityOrder = ['Extreme', 'Severe', 'Moderate'];
    const severityMeta: Record<string, { emoji: string, label: string }> = {
        'Extreme': { emoji: '🔴', label: 'Nivel Rojo' },
        'Severe': { emoji: '🟠', label: 'Nivel Naranja' },
        'Moderate': { emoji: '🟡', label: 'Nivel Amarillo' }
    };

    const sendMessage = async (text: string) => {
        if (!text.trim()) return;
        if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
            console.error("Missing Telegram secrets. Cannot send message.");
            return;
        }
        const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                chat_id: env.TELEGRAM_CHAT_ID,
                text: text,
                parse_mode: 'Markdown'
            })
        });
        if (!response.ok) {
            console.error(`Error sending Telegram message (${response.status}):`, await response.text());
        } else {
            console.log("Telegram message part sent.");
            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
            await supabase.from('notification_logs').insert({
                type: 'telegram',
                recipient: env.TELEGRAM_CHAT_ID,
                alert_id: `scheduled-summary-${new Date().toISOString().split('T')[0]}`
            });
        }
    };

    let currentMessage = `⚠️ *AVISOS AEMET ACTIVOS* (${total} en total)\n\n`;
    const MAX_LENGTH = 4000; // Telegram message limit is 4096 characters

    for (const sev of severityOrder) {
        if (!groups[sev]) continue;
        const events = Object.keys(groups[sev]).sort();

        for (const eventName of events) {
            const meta = severityMeta[sev] || { emoji: '⚪', label: sev };
            const sectionHeader = `${meta.emoji} *${eventName} (${meta.label})*:\n`;

            if (currentMessage.length + sectionHeader.length > MAX_LENGTH) {
                await sendMessage(currentMessage);
                currentMessage = sectionHeader;
            } else {
                currentMessage += sectionHeader;
            }

            for (const a of groups[sev][eventName]) {
                const dateStr = new Date(a.expires).toLocaleString('es-ES', {
                    day: '2-digit', month: '2-digit', year: 'numeric',
                    hour: '2-digit', minute: '2-digit'
                });
                const line = `📍 ${a.area_desc} ⌚ Expira: ${dateStr}\n`;

                if (currentMessage.length + line.length > MAX_LENGTH) {
                    await sendMessage(currentMessage);
                    currentMessage = line;
                } else {
                    currentMessage += line;
                }
            }
            currentMessage += `\n`;
        }
    }

    if (currentMessage.trim()) {
        // Append a persuasive footer to the final message part
        const footer = `\n🔗 *Vincula tu perfil:* Para recibir avisos personalizados y la previsión diaria en tu móvil, escríbeme:\n\`/start tu_email@ejemplo.com\``;

        if (currentMessage.length + footer.length > MAX_LENGTH) {
            await sendMessage(currentMessage);
            await sendMessage(footer);
        } else {
            await sendMessage(currentMessage + footer);
        }
    }
}

function extractPhenomenon(event: string): string {
    const lower = (event || 'Aviso').toLowerCase();
    let clean = lower;
    if (clean.startsWith('aviso de ')) {
        clean = clean.substring(9);
    }
    const idx = clean.indexOf(' de nivel');
    if (idx !== -1) {
        clean = clean.substring(0, idx);
    }
    return clean.trim();
}

function filterHighestSeverityAlerts(alerts: any[]): any[] {
    const priority: Record<string, number> = {
        'extreme': 4,
        'severe': 3,
        'moderate': 2,
        'minor': 1
    };

    const grouped = new Map<string, any>();
    for (const alert of alerts) {
        const key = `${extractPhenomenon(alert.event)}-${alert.area_desc}`.toLowerCase();
        const severityKey = (alert.severity || 'Moderate').toLowerCase();
        const currentPriority = priority[severityKey] || 0;

        const existing = grouped.get(key);
        if (!existing) {
            grouped.set(key, alert);
        } else {
            const existingSeverityKey = (existing.severity || 'Moderate').toLowerCase();
            const existingPriority = priority[existingSeverityKey] || 0;
            if (currentPriority > existingPriority) {
                grouped.set(key, alert);
            }
        }
    }
    return Array.from(grouped.values());
}

async function sendUserNotifications(rawAlerts: any[], env: Env) {
    const alerts = filterHighestSeverityAlerts(rawAlerts);
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

    // Send email via Gmail SMTP using nodemailer
    const sendEmail = async (to: string, subject: string, htmlBody: string): Promise<void> => {
        if (!env.GMAIL_USER || !env.GMAIL_PASS) {
            console.error('[Email] GMAIL_USER or GMAIL_PASS not configured, skipping email.');
            return;
        }
        const transporter = nodemailer.createTransport({
            host: 'smtp.gmail.com',
            port: 465,
            secure: true,
            auth: {
                user: env.GMAIL_USER,
                pass: env.GMAIL_PASS
            },
            connectionTimeout: 15000,
            socketTimeout: 15000
        });
        await transporter.sendMail({
            from: `"MeteoAlerta" <${env.GMAIL_USER}>`,
            to,
            subject,
            html: htmlBody
        });
    };

    console.log(`[Notification] Processing ${alerts.length} new alerts for users.`);

    const severityToColor: Record<string, string> = {
        'Extreme': 'red',
        'Severe': 'orange',
        'Moderate': 'yellow',
        'Minor': 'green'
    };

    const emailNotifications = new Map<string, { userId: string, alerts: any[] }>();
    const tgNotifications = new Map<string, { userId: string, chatId: string, alert: any }[]>();
    const pushNotifications = new Map<string, { userId: string, sub: any, alert: any }[]>();

    // BATCH QUERIES TO AVOID TIMEOUTS
    const allAreaDescs = [...new Set(alerts.map(a => a.area_desc))];
    const { data: mappingsData } = await supabase
        .from('postal_code_mapping')
        .select('postal_code, aemet_zone_name')
        .in('aemet_zone_name', allAreaDescs);

    const areaToPostalCodes = new Map<string, string[]>();
    if (mappingsData) {
        for (const m of mappingsData) {
            if (!areaToPostalCodes.has(m.aemet_zone_name)) areaToPostalCodes.set(m.aemet_zone_name, []);
            areaToPostalCodes.get(m.aemet_zone_name)!.push(m.postal_code);
        }
    }

    const allPostalCodes = [...new Set(mappingsData?.map(m => m.postal_code) || [])];
    if (allPostalCodes.length === 0) return;

    const { data: matchedUsersData } = await supabase
        .from('users')
        .select('id, email, preferred_severities, preferred_event_types, phone, telegram_chat_id, postal_code')
        .in('postal_code', allPostalCodes);

    const matchedUsers = matchedUsersData || [];
    if (matchedUsers.length === 0) return;

    const userIds = matchedUsers.map(u => u.id);

    const { data: pushData } = await supabase
        .from('push_subscriptions')
        .select('user_id, endpoint, p256dh, auth')
        .in('user_id', userIds);
    const pushSubs = pushData || [];

    const allNotifKeys = alerts.map(a => `${a.event || 'Aviso'}-${a.severity || 'Moderate'}-${a.area_desc}`.replace(/\s+/g, '-').toLowerCase());
    
    // We fetch logs in chunks if necessary, but since userIds and allNotifKeys are usually small, it should be fine
    const { data: logsData } = await supabase
        .from('notification_logs')
        .select('type, recipient, alert_id, user_id')
        .in('user_id', userIds)
        .in('alert_id', allNotifKeys);
    
    const existingLogs = logsData || [];
    // For push: check by user_id (all subscriptions of a user share one log entry per alert)
    // For email/telegram: check by recipient (email address or chat_id)
    const hasLog = (type: string, recipient: string, alert_id: string, userId?: string) => {
        if (type === 'push' && userId) {
            return existingLogs.some(l => l.type === 'push' && l.user_id === userId && l.alert_id === alert_id);
        }
        return existingLogs.some(l => l.type === type && l.recipient === recipient && l.alert_id === alert_id);
    };

    for (const alert of alerts) {
        const postalCodes = areaToPostalCodes.get(alert.area_desc) || [];
        if (postalCodes.length === 0) continue;

        const usersForAlert = matchedUsers.filter(u => postalCodes.includes(u.postal_code));
        if (usersForAlert.length === 0) continue;

        const severity = alert.severity || 'Moderate';
        const event = alert.event || 'Aviso';
        const alertColor = severityToColor[severity] || 'yellow';
        const notifKey = `${event}-${severity}-${alert.area_desc}`.replace(/\s+/g, '-').toLowerCase();
        const alertWithKey = { ...alert, notifKey };

        for (const user of usersForAlert) {
            const matchesSeverity = user.preferred_severities.includes(alertColor);
            const matchesPhenomenon = !user.preferred_event_types || user.preferred_event_types.length === 0 || user.preferred_event_types.some((p: string) => {
                return event.toLowerCase().includes(p.toLowerCase()) || p.toLowerCase().includes(event.toLowerCase());
            });

            if (matchesSeverity && matchesPhenomenon) {
                // 1. Email matching
                if (hasLog('email', user.email, notifKey)) {
                    console.log(`[Notification] Email ya enviado a ${user.email} para ${notifKey}, omitiendo.`);
                } else {
                    if (!emailNotifications.has(user.email)) {
                        emailNotifications.set(user.email, { userId: user.id, alerts: [] });
                    }
                    emailNotifications.get(user.email)!.alerts.push(alertWithKey);
                }

                // 2. Telegram matching
                if (user.telegram_chat_id && env.TELEGRAM_BOT_TOKEN) {
                    if (hasLog('telegram', user.telegram_chat_id, notifKey)) {
                        console.log(`[Notification] Telegram ya enviado a ${user.telegram_chat_id} para ${notifKey}, omitiendo.`);
                    } else {
                        if (!tgNotifications.has(user.email)) {
                            tgNotifications.set(user.email, []);
                        }
                        tgNotifications.get(user.email)!.push({ userId: user.id, chatId: user.telegram_chat_id, alert: alertWithKey });
                    }
                }
            }

            // 3. Web Push matching - INDEPENDENT of severity (gravedad)
            if (matchesPhenomenon) {
                const userPushSubs = pushSubs.filter(s => s.user_id === user.id);
                if (userPushSubs.length > 0) {
                    // Check by user_id: if ANY log exists for this user+alert, skip all subs
                    if (hasLog('push', user.id, notifKey, user.id)) {
                        console.log(`[Notification] Push ya enviado al usuario ${user.email} para ${notifKey}, omitiendo todas sus suscripciones.`);
                    } else {
                        if (!pushNotifications.has(user.email)) {
                            pushNotifications.set(user.email, []);
                        }
                        for (const sub of userPushSubs) {
                            pushNotifications.get(user.email)!.push({ userId: user.id, sub, alert: alertWithKey });
                        }
                    }
                }
            }
        }
    }

    // Send Grouped Emails
    const logsToInsert: any[] = [];

    for (const [email, { userId: emailUserId, alerts: rawUserAlerts }] of emailNotifications.entries()) {
        if (rawUserAlerts.length === 0) continue;
        const userAlerts = filterHighestSeverityAlerts(rawUserAlerts);
        if (userAlerts.length === 0) continue;
        
        const subject = `⚠️ AEMET: Tienes ${userAlerts.length} ${userAlerts.length === 1 ? 'nuevo aviso' : 'nuevos avisos'} en tu zona`;
        try {
            const textAlerts = userAlerts.map(a => `- ${a.event} (${a.severity}) en ${a.area_desc}`).join('\n');
            const textBody = `⚠️ Alertas AEMET\n\nTienes ${userAlerts.length} nuevos avisos en tu zona:\n\n${textAlerts}\n\nPara ver el mapa interactivo en vivo, visita: https://alertasmeteo.vercel.app/\n\nPara darte de baja de estas notificaciones, haz clic aquí: https://alertasmeteo.vercel.app/unsubscribe?email=${encodeURIComponent(email)}`;
            await sendEmail(email, subject, getGroupedAlertsHtml(userAlerts, email));
            console.log(`[Notification] Grouped email sent to ${email} with ${userAlerts.length} alerts`);
            
            for (const alert of userAlerts) {
                logsToInsert.push({ type: 'email', recipient: email, alert_id: alert.notifKey, user_id: emailUserId });
            }
        } catch (mailErr: any) {
            console.error(`[Notification] Grouped email failed for ${email}:`, mailErr.message);
        }
    }

    // Send Grouped Telegrams
    let mapUrl = '';
    if (tgNotifications.size > 0) {
        try {
            mapUrl = await getActiveAlertsMapUrl(env);
        } catch (e: any) {
            console.error("[Notification] Error generating map URL for Telegram:", e.message);
        }
    }

    for (const [email, userTgData] of tgNotifications.entries()) {
        if (userTgData.length === 0) continue;
        const chatId = userTgData[0].chatId;

        // Utilizamos la funcion global de filtrado para mantener consistencia con email/push
        const rawAlerts = userTgData.map(d => d.alert);
        const tgAlerts = filterHighestSeverityAlerts(rawAlerts);
        // Volvemos a mapear al formato userTgData para guardar los logs
        const filteredTgData = userTgData.filter(d => tgAlerts.some(a => a.notifKey === d.alert.notifKey));

        if (tgAlerts.length === 0) continue;

        let tgText = `🚨 <b>TIENES ${tgAlerts.length} ${tgAlerts.length === 1 ? 'NUEVO AVISO' : 'NUEVOS AVISOS'} AEMET</b>\n`;
        
        tgAlerts.forEach((alert) => {
            const severity = alert.severity || 'Moderate';
            const event = alert.event || 'Aviso';
            const rawSeverityTg = severity.toLowerCase();
            let severityEsTg = 'Amarillo';
            if (rawSeverityTg === 'severe') severityEsTg = 'Naranja';
            else if (rawSeverityTg === 'extreme') severityEsTg = 'Rojo';
            const emoji = severity === 'Extreme' ? '🔴' : (severity === 'Severe' ? '🟠' : (severity === 'Moderate' ? '🟡' : '🟢'));

            tgText += `\n${emoji} <b>NUEVA ALERTA: ${event}</b>\n` +
                `📍 <b>Zona:</b> ${alert.area_desc}\n` +
                `⚠️ <b>Nivel:</b> ${severityEsTg}\n` +
                `⌚ <b>Caduca:</b> ${new Date(alert.expires).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' })}\n` +
                `📢 <i>${alert.instruction || 'Siga las recomendaciones de las autoridades.'}</i>\n` +
                `----------------------------------------\n`;
        });

        tgText += `\n🌍 <a href="https://alertasmeteo.vercel.app/">Ver mapa interactivo en vivo</a>`;

        try {
            // Enviar el mapa de la península (como en el reporte diario)
            if (mapUrl) {
                const tgPhotoUrl = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendPhoto`;
                await fetch(tgPhotoUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ chat_id: chatId, photo: mapUrl, parse_mode: 'HTML' })
                });
            }

            const tgUrl = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;
            const tgResp = await fetch(tgUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ chat_id: chatId, text: tgText, parse_mode: 'HTML' })
            });
            if (tgResp.ok) {
                console.log(`[Notification] Grouped Telegram sent to ${chatId} with ${tgAlerts.length} alerts`);
                for (const tgItem of filteredTgData) {
                    logsToInsert.push({ type: 'telegram', recipient: chatId, alert_id: tgItem.alert.notifKey, user_id: tgItem.userId });
                }
            } else {
                console.error(`[Notification] Grouped Telegram error ${tgResp.status}`);
            }
        } catch (err: any) {
            console.error(`[Notification] Grouped Telegram exception: ${err.message}`);
        }
    }

    // Send Personalised Web Push Notifications (independent of severity, but matching postcode & event)
    if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) {
        const priorityMap: Record<string, number> = { 'extreme': 4, 'severe': 3, 'moderate': 2, 'minor': 1 };
        const severityOrder: Record<string, number> = { Extreme: 4, Severe: 3, Moderate: 2, Minor: 1 };
        const severityLabel: Record<string, string> = {
            Extreme: 'Nivel Rojo 🔴',
            Severe: 'Nivel Naranja 🟠',
            Moderate: 'Nivel Amarillo 🟡',
            Minor: 'Nivel Verde 🟢'
        };

        for (const [email, userPushes] of pushNotifications.entries()) {
            if (userPushes.length === 0) continue;

            // 1. Get unique alerts for this user (highest severity per phenomenon + zone)
            const seenAlertKeys = new Map<string, { alert: any; userId: string; priority: number }>();
            for (const item of userPushes) {
                const key = `${extractPhenomenon(item.alert.event)}-${item.alert.area_desc}`.toLowerCase();
                const severityKey = (item.alert.severity || 'Moderate').toLowerCase();
                const currentPriority = priorityMap[severityKey] || 0;
                const existing = seenAlertKeys.get(key);
                if (!existing || currentPriority > existing.priority) {
                    seenAlertKeys.set(key, { alert: item.alert, userId: item.userId, priority: currentPriority });
                }
            }
            const uniqueAlerts = Array.from(seenAlertKeys.values()).map(x => x.alert);
            const userId = Array.from(seenAlertKeys.values())[0]?.userId;
            if (uniqueAlerts.length === 0 || !userId) continue;

            // 2. Get ALL unique subscriptions for this user
            const uniqueSubsMap = new Map<string, any>();
            for (const item of userPushes) {
                if (!uniqueSubsMap.has(item.sub.endpoint)) {
                    uniqueSubsMap.set(item.sub.endpoint, item.sub);
                }
            }
            const allSubs = Array.from(uniqueSubsMap.values());

            // 3. Build the push message (same payload for all subscriptions)
            const topAlert = [...uniqueAlerts].sort((a, b) =>
                (severityOrder[b.severity] || 0) - (severityOrder[a.severity] || 0)
            )[0];
            const label = severityLabel[topAlert.severity] || 'Aviso meteorológico ⚠️';
            const title = uniqueAlerts.length === 1
                ? `Aviso AEMET — ${label}`
                : `${uniqueAlerts.length} nuevos avisos AEMET`;
            const body = uniqueAlerts.length === 1
                ? `${topAlert.event} en ${topAlert.area_desc}.`
                : `${topAlert.event} y ${uniqueAlerts.length - 1} más. Pulsa para ver el mapa.`;
            const pushMessage = {
                title,
                body,
                icon: '/icons/icon-192x192.png',
                badge: '/icons/icon-72x72.png',
                tag: 'aemet-alert',
                renotify: true,
                data: { url: uniqueAlerts.length === 1 ? `/?alert=${topAlert.aemet_id}` : '/?tab=alertas' }
            };

            // 4. Send to EACH unique subscription
            for (const sub of allSubs) {
                try {
                    const pushSubscription = {
                        endpoint: sub.endpoint,
                        keys: { p256dh: sub.p256dh, auth: sub.auth }
                    };
                    const { headers: pushHeaders, method: pushMethod, body: pushBody } = await buildPushPayload(
                        pushMessage,
                        pushSubscription,
                        {
                            subject: 'mailto:' + env.GMAIL_USER,
                            publicKey: env.VAPID_PUBLIC_KEY,
                            privateKey: env.VAPID_PRIVATE_KEY
                        }
                    );
                    const res = await fetch(sub.endpoint, { method: pushMethod, headers: pushHeaders, body: pushBody });
                    if (res.ok) {
                        console.log(`[Notification] Push sent to user ${email} via ${sub.endpoint.substring(0, 40)}...`);
                        for (const alert of uniqueAlerts) {
                            // Store recipient=userId so the DB unique constraint (user_id,type,alert_id) deduplicates correctly
                            logsToInsert.push({ type: 'push', recipient: userId, alert_id: alert.notifKey, user_id: userId });
                        }
                    } else if (res.status === 410 || res.status === 404) {
                        await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
                        console.log(`[Notification] Expired push subscription removed for user ${email}: ${sub.endpoint.substring(0, 40)}`);
                    } else {
                        console.error(`[Notification] Push failed for user ${email} (${res.status}): ${sub.endpoint.substring(0, 40)}`);
                    }
                } catch (pushErr: any) {
                    console.error(`[Notification] Push exception for user ${email} (${sub.endpoint.substring(0, 40)}):`, pushErr.message);
                }
            }
        }
    }

    // Batch insert all notification logs in one subrequest (deduplicating in JS first)
    if (logsToInsert.length > 0) {
        const uniqueLogs = [];
        const seenLogKeys = new Set();
        for (const log of logsToInsert) {
            const key = `${log.user_id}-${log.type}-${log.alert_id}`;
            if (!seenLogKeys.has(key)) {
                seenLogKeys.add(key);
                uniqueLogs.push(log);
            }
        }
        const { error: logErr } = await supabase
            .from('notification_logs')
            .insert(uniqueLogs);
        if (logErr) console.error('[Notification] Failed to batch insert logs:', logErr.message);
        else console.log(`[Notification] Batch inserted ${uniqueLogs.length} unique notification logs.`);
    }
}

/* ── Plantillas de correo con la identidad de MeteoAlerta ───────────
   Estilos críticos en línea (Gmail/Outlook ignoran gran parte de
   <style>); el <style> sólo aporta los media queries de móvil. */

const MA_FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"

function maEscape(v: unknown): string {
    return String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
}

function maPill(text: string, bg: string, fg: string): string {
    return `<span style="display:inline-block;background:${bg};color:${fg};font-size:12.5px;font-weight:600;padding:5px 12px;border-radius:999px;margin:0 6px 6px 0;line-height:1.4;">${maEscape(text)}</span>`
}

function maSeverityPill(severityEs: string): string {
    const map: Record<string, [string, string]> = {
        'Rojo': ['#fee2e2', '#b91c1c'],
        'Naranja': ['#ffedd5', '#c2410c'],
        'Amarillo': ['#fef9c3', '#a16207'],
    }
    const [bg, fg] = map[severityEs] || ['#e2e8f0', '#334155']
    return maPill(`Nivel ${severityEs}`, bg, fg)
}

function maButton(href: string, label: string): string {
    return `
        <table role="presentation" cellpadding="0" cellspacing="0" class="ma-btn" style="margin:24px 0 8px;">
            <tr>
                <td style="background:#2563eb;border-radius:10px;">
                    <a href="${href}" style="display:inline-block;background:#2563eb;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;padding:13px 28px;border-radius:10px;">${maEscape(label)}</a>
                </td>
            </tr>
        </table>`
}

function maPage(title: string, content: string, opts: { appUrl?: string; unsubscribe?: string } = {}): string {
    const appUrl = opts.appUrl || 'https://alertasmeteo.vercel.app'
    const unsub = opts.unsubscribe ? `
            <p style="margin:14px 0 0;font-size:12.5px;color:#64748b;line-height:1.6;">
                ¿Ya no deseas recibir estos correos?
                <a href="${opts.unsubscribe}" style="color:#dc2626;font-weight:600;text-decoration:underline;">Darse de baja</a>
            </p>` : ''
    return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${maEscape(title)}</title>
<style>
    @media (max-width:480px){
        .ma-pad{padding:22px 18px !important}
        .ma-head{padding:22px 18px !important}
        .ma-foot{padding:18px 14px !important}
        .ma-btn a{display:block !important;width:100% !important;box-sizing:border-box;text-align:center}
        .ma-h1{font-size:21px !important}
    }
</style>
</head>
<body style="margin:0;padding:0;background:#eef2f7;font-family:${MA_FONT};-webkit-text-size-adjust:100%;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f7;">
<tr><td align="center" style="padding:28px 12px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;box-shadow:0 4px 16px rgba(15,23,42,0.06);">
        <tr><td class="ma-head" style="background:linear-gradient(135deg,#003f87 0%,#2563eb 100%);padding:26px 32px;">
            <span style="font-size:24px;line-height:1;">⛅</span><span style="color:#ffffff;font-size:21px;font-weight:700;letter-spacing:-0.4px;vertical-align:middle;">&nbsp;MeteoAlerta</span>
            <div style="color:#bfdbfe;font-size:12.5px;margin-top:6px;">Alertas meteorológicas en tiempo real</div>
        </td></tr>
        <tr><td class="ma-pad" style="padding:28px 32px;">
            ${content}
        </td></tr>
        <tr><td class="ma-foot" style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:20px 32px;text-align:center;">
            <p style="margin:0;font-size:13px;color:#64748b;line-height:1.7;">
                <strong style="color:#003f87;">MeteoAlerta</strong> · Avisos y prevención meteorológica<br>
                <a href="${appUrl}" style="color:#2563eb;text-decoration:none;">${appUrl.replace(/^https?:\/\//, '')}</a>
            </p>
            ${unsub}
            <p style="margin:12px 0 0;font-size:11px;color:#94a3b8;">© ${new Date().getFullYear()} MeteoAlerta. Este es un mensaje automático.</p>
        </td></tr>
    </table>
</td></tr>
</table>
</body>
</html>`
}

function getGroupedAlertsHtml(alerts: any[], email?: string): string {
    const alertBlocks = alerts.map(alert => {
        const rawSeverity = (alert.severity || 'Moderate').toLowerCase();
        let severityEs = 'Amarillo';
        if (rawSeverity === 'severe') severityEs = 'Naranja';
        else if (rawSeverity === 'extreme') severityEs = 'Rojo';
        const event = alert.event || 'Aviso';

        return `
            <div style="border:1px solid #e2e8f0;background:#f8fafc;border-radius:12px;padding:18px 20px;margin:0 0 16px;">
                <div style="margin-bottom:10px;">
                    ${maSeverityPill(severityEs)}
                    <span style="display:inline-block;font-size:16px;font-weight:700;color:#1e293b;vertical-align:middle;">${maEscape(event)}</span>
                </div>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;color:#1e293b;line-height:1.6;">
                    <tr><td style="padding:3px 0;"><strong style="color:#64748b;">📍 Zona:</strong> ${maEscape(alert.area_desc)}</td></tr>
                    <tr><td style="padding:3px 0;"><strong style="color:#64748b;">📅 Inicio:</strong> ${new Date(alert.effective).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' })}</td></tr>
                    <tr><td style="padding:3px 0;"><strong style="color:#64748b;">⌚ Fin:</strong> ${new Date(alert.expires).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' })}</td></tr>
                </table>
                <p style="margin:12px 0 0;font-size:14px;color:#334155;line-height:1.6;">${maEscape(alert.description || 'Sin descripción detallada.')}</p>
                <div style="background:#fffbeb;border-left:3px solid #f59e0b;border-radius:0 8px 8px 0;padding:12px 14px;margin-top:12px;">
                    <p style="margin:0;font-size:13.5px;color:#92400e;line-height:1.6;"><strong>Instrucciones:</strong><br><em>${maEscape(alert.instruction || 'Siga las recomendaciones de protección civil.')}</em></p>
                </div>
            </div>
        `;
    }).join('');

    const unsubscribe = email
        ? `https://alertasmeteo.vercel.app/unsubscribe?email=${encodeURIComponent(email)}`
        : undefined

    return maPage(`Tienes ${alerts.length} nuevos avisos`, `
        <h1 class="ma-h1" style="margin:0 0 8px;font-size:24px;font-weight:700;color:#1e293b;letter-spacing:-0.5px;line-height:1.3;">⚠️ Tienes ${alerts.length} ${alerts.length === 1 ? 'nuevo aviso' : 'nuevos avisos'} en tu zona</h1>
        <p style="margin:0 0 20px;font-size:14.5px;color:#64748b;line-height:1.6;">Se ha activado un aviso meteorológico para el código postal asociado a ${alerts.length === 1 ? 'esta zona' : 'estas zonas'}.</p>
        ${alertBlocks}
        <p style="margin:4px 0 0;font-size:13px;color:#64748b;line-height:1.6;">Recibes este correo porque estás suscrito a las alertas para el código postal asociado a estas zonas.</p>
    `, { unsubscribe })
}

async function sendTestEmail(alertId: string, testEmail: string, env: Env): Promise<{ success: boolean, message: string }> {
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

    // Try searching by aemet_id first, then by id (UUID)
    let { data: alert, error } = await supabase.from('weather_alerts').select('*').eq('aemet_id', alertId).single();
    if (error || !alert) {
        const { data: data2, error: error2 } = await supabase.from('weather_alerts').select('*').eq('id', alertId).single();
        alert = data2;
        error = error2;
    }

    if (error || !alert) {
        return { success: false, message: `Alert ${alertId} not found in database.` };
    }

    const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: { user: env.GMAIL_USER, pass: env.GMAIL_PASS }
    });

    const severity = alert.severity || 'Moderate';
    const event = alert.event || 'Aviso';

    try {
        const textBody = `[TEST] ⚠️ Alertas AEMET\n\nSe ha recibido una alerta de prueba: ${event} (${severity}) en ${alert.area_desc || 'tu zona'}.\n\nPara ver más detalles, accede a la web: https://alertasmeteo.vercel.app/`;
        await transporter.sendMail({
            from: `"MeteoAlerta" <${env.GMAIL_USER}>`,
            to: testEmail,
            subject: `[TEST] ⚠️ AEMET: ${event} (${severity})`,
            html: getGroupedAlertsHtml([alert]),
            text: textBody
        });
        return { success: true, message: "Email sent." };
    } catch (mailErr: any) {
        return { success: false, message: `Email failed: ${mailErr.message} ` };
    }
}

async function sendTestWhatsApp(alertId: string, phone: string, env: Env): Promise<{ success: boolean, message: string }> {
    if (!env.GREEN_API_ID_INSTANCE && (!env.WHATSAPP_SERVER_URL || !env.WHATSAPP_API_KEY)) {
        return { success: false, message: "Missing WhatsApp configuration in environment (Green API or Legacy)." };
    }

    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

    // Try searching by aemet_id first, then by id (UUID)
    let { data: alert, error } = await supabase.from('weather_alerts').select('*').eq('aemet_id', alertId).single();
    if (error || !alert) {
        const { data: data2, error: error2 } = await supabase.from('weather_alerts').select('*').eq('id', alertId).single();
        alert = data2;
        error = error2;
    }

    if (error || !alert) {
        return { success: false, message: `Alert ${alertId} not found in database.` };
    }

    const severity = alert.severity || 'Moderate';
    const event = alert.event || 'Aviso';
    const emoji = severity === 'Extreme' ? '🔴' : (severity === 'Severe' ? '🟠' : (severity === 'Moderate' ? '🟡' : '🟢'));

    // Asegurar formato 34...
    let phoneClean = phone.replace(/\s/g, '');
    if (!phoneClean.startsWith('34')) {
        phoneClean = '34' + phoneClean;
    }

    const waText = `🧪 * TEST ALERTA AEMET: ${event}*\n\n` +
        `📍 * Zona:* ${alert.area_desc} \n` +
        `⚠️ * Nivel:* ${severity} ${emoji} \n` +
        `⌚ * Caduca:* ${new Date(alert.expires).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' })} \n\n` +
        `📝 * Descripción:* ${alert.description || 'Sin descripción.'} \n\n` +
        `📢 * Instrucciones:* ${alert.instruction || 'Siga las recomendaciones de las autoridades.'} `;

    return await sendWhatsAppMessage(phone, waText, env);
}

async function sendWhatsAppMessage(phone: string, text: string, env: Env): Promise<{ success: boolean, message: string }> {
    const idInstance = env.GREEN_API_ID_INSTANCE?.trim();
    const apiToken = env.GREEN_API_TOKEN_INSTANCE?.trim();

    // Fallback to legacy Evolution API if Green API is not configured
    if (!idInstance || !apiToken) {
        return await sendWhatsAppMessageLegacy(phone, text, env);
    }

    // Validar formato: debe ser internacional (sin el +)
    let phoneClean = phone.replace(/\D/g, ''); // Solo números
    if (phoneClean.length === 9) {
        phoneClean = '34' + phoneClean; // Asumir España si son 9 dígitos
    }

    try {
        const url = `https://api.green-api.com/waInstance${idInstance}/sendMessage/${apiToken}`;

        const resp = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                chatId: `${phoneClean}@c.us`,
                message: text
            })
        });

        if (resp.ok) {
            const data: any = await resp.json();
            return { success: true, message: `WhatsApp sent (ID: ${data.idMessage})` };
        } else {
            const errorText = await resp.text();
            console.error(`[WhatsApp] Green API Error ${resp.status}: ${errorText}`);
            return { success: false, message: `Green API returned ${resp.status}: ${errorText}` };
        }
    } catch (waErr: any) {
        console.error(`[WhatsApp] Exception: ${waErr.message}`);
        return { success: false, message: `Green API fetch error: ${waErr.message}` };
    }
}

async function sendWhatsAppFile(phone: string, urlFile: string, fileName: string, caption: string, env: Env): Promise<{ success: boolean, message: string }> {
    const idInstance = env.GREEN_API_ID_INSTANCE?.trim();
    const apiToken = env.GREEN_API_TOKEN_INSTANCE?.trim();

    if (!idInstance || !apiToken) {
        return { success: false, message: "Green API not configured for files." };
    }

    let phoneClean = phone.replace(/\D/g, '');
    if (phoneClean.length === 9) phoneClean = '34' + phoneClean;

    try {
        const url = `https://api.green-api.com/waInstance${idInstance}/sendFileByUrl/${apiToken}`;
        const resp = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                chatId: `${phoneClean}@c.us`,
                urlFile: urlFile,
                fileName: fileName,
                caption: caption
            })
        });

        if (resp.ok) {
            const data: any = await resp.json();
            return { success: true, message: `WhatsApp file sent (ID: ${data.idMessage})` };
        } else {
            const errorText = await resp.text();
            console.error(`[WhatsApp] Green API File Error ${resp.status}: ${errorText}`);
            return { success: false, message: `Green API returned ${resp.status}: ${errorText}` };
        }
    } catch (err: any) {
        console.error(`[WhatsApp] Exception: ${err.message}`);
        return { success: false, message: `Green API fetch error: ${err.message}` };
    }
}

async function sendTelegramPhoto(chatId: string, photoUrl: string, caption: string, env: Env): Promise<{ success: boolean, message: string }> {
    if (!env.TELEGRAM_BOT_TOKEN) {
        return { success: false, message: "Missing Telegram bot token." };
    }

    try {
        const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendPhoto`;
        const resp = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                chat_id: chatId,
                photo: photoUrl,
                caption: caption,
                parse_mode: 'Markdown'
            })
        });

        if (resp.ok) {
            return { success: true, message: `Telegram photo sent successfully` };
        } else {
            const errorText = await resp.text();
            console.error(`[Telegram] API Error ${resp.status}: ${errorText}`);
            return { success: false, message: `Telegram returned ${resp.status}: ${errorText}` };
        }
    } catch (err: any) {
        console.error(`[Telegram] Exception: ${err.message}`);
        return { success: false, message: `Telegram fetch error: ${err.message}` };
    }
}

async function sendTelegramMessage(chatId: string, text: string, env: Env, parseMode: string = 'Markdown'): Promise<{ success: boolean, message: string }> {
    if (!env.TELEGRAM_BOT_TOKEN) return { success: false, message: "Missing token" };
    try {
        const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;
        const resp = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            // parseMode '' → sin parse_mode: para textos con caracteres Markdown arbitrarios (errores, logs)
            body: JSON.stringify({ chat_id: chatId, text: text, ...(parseMode ? { parse_mode: parseMode } : {}) })
        });
        return resp.ok ? { success: true, message: "Sent" } : { success: false, message: "Error" };
    } catch (e: any) {
        return { success: false, message: e.message };
    }
}

async function sendIntegratedWhatsAppPrediction(phone: string, env: Env): Promise<{ success: boolean, message: string }> {
    try {
        const fullPrediction = await fetchAemetFullPrediction(env);
        const mapUrl = await getActiveAlertsMapUrl(env);
        const fenomenos = extractFenomenosSignificativos(fullPrediction);

        const dateStr = new Date().toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });
        const caption = `☀️ *PREDICCIÓN NACIONAL AEMET (${dateStr})*\n\n` +
            `🔹 *Fenómenos Significativos:*\n${fenomenos}\n\n` +
            `🌍 Alertas en tiempo real: alertasmeteo.vercel.app`;

        const finalCaption = caption.length > 1000 ? caption.substring(0, 997) + "..." : caption;
        return await sendWhatsAppFile(phone, mapUrl, "mapa_alertas.png", finalCaption, env);
    } catch (err: any) {
        return { success: false, message: `Error integrated test: ${err.message}` };
    }
}

function extractFenomenosSignificativos(fullText: string): string {
    // Normalizar texto para quitar acentos y facilitar la búsqueda
    const normalized = fullText.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const aStartMatch = normalized.match(/A\.- FENOMENOS SIGNIFICATIVOS/i);
    if (aStartMatch && aStartMatch.index !== undefined) {
        const relevantPart = fullText.slice(aStartMatch.index);
        const bPartSplit = relevantPart.split(/B\.- PREDICCI/i);
        return bPartSplit[0].replace(/^A\.- FENÓMENOS SIGNIFICATIVOS\s*/i, '').replace(/^A\.- FENOMENOS SIGNIFICATIVOS\s*/i, '').trim().replace(/\s+/g, ' ');
    }
    return "No se encontraron fenómenos significativos específicos hoy.";
}

async function sendDailyForecastsToAll(env: Env, channel: string = 'all'): Promise<{ success: boolean, message?: string, count?: number }> {
    console.log(`[DailyAutomation] Starting daily forecast distribution (Channel: ${channel})...`);
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

    try {
        // Fetch all users to avoid type mismatch issues in the query (string "true" vs boolean true)
        const { data: allUsers, error } = await supabase
            .from('users')
            .select('id, phone, daily_forecast, email, telegram_chat_id')
            .limit(1000);

        if (error) throw new Error(`Database error fetching users: ${error.message}`);

        console.log(`[DailyAutomation] DB returned ${allUsers?.length || 0} total rows from 'users' table.`);

        // Filter users who have daily_forecast truthy (handles boolean true, string "true", number 1, etc.)
        // But explicitly EXCLUDES null, undefined, false, or the string "false"
        const users = (allUsers || []).filter(u => {
            const val = u.daily_forecast;
            const isSubscribed = val && String(val).toLowerCase() !== 'false';
            if (isSubscribed) {
                console.log(`[DailyAutomation] User ${u.email} is SUBSCRIBED (value: ${JSON.stringify(val)})`);
            }
            return isSubscribed;
        });

        if (!users || users.length === 0) {
            console.log("[DailyAutomation] No active subscribers found after filtering.");
            return { success: true, count: 0 };
        }

        console.log(`[DailyAutomation] Found ${users.length} subscribers in total.`);

        const fullPrediction = await fetchAemetFullPrediction(env);
        const mapUrl = await getActiveAlertsMapUrl(env);
        const fenomenos = extractFenomenosSignificativos(fullPrediction);
        const dateStr = new Date().toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });

        const caption = `☀️ *PREVISIÓN DIARIA AEMET (${dateStr})*\n\n` +
            `🔹 *Fenómenos Significativos:*\n${fenomenos}\n\n` +
            `🌍 Gestiona tu suscripción: alertasmeteo.vercel.app`;
        const finalCaption = caption.length > 1000 ? caption.substring(0, 997) + "..." : caption;

        let sentCount = 0;
        for (const user of users) {
            let sentToAnyChannel = false;

            // --- WhatsApp Dispatch (OFF) ---
            /*
            if (user.phone && (channel === 'all' || channel === 'whatsapp')) {
                console.log(`[DailyAutomation] Processing user WA: ${u.email} (${u.phone})`);
                const result = await sendWhatsAppFile(u.phone, mapUrl, "prevision.png", finalCaption, env);
                if (result.success) {
                    sentToAnyChannel = true;
                    console.log(`[DailyAutomation] ✅ WA Sent successfully to ${u.phone}`);
                } else {
                    console.warn(`[DailyAutomation] ❌ WA Failed for ${u.phone}: ${result.message}`);
                }
            }
            */

            // --- Telegram Dispatch ---
            if (user.telegram_chat_id && env.TELEGRAM_BOT_TOKEN && (channel === 'all' || channel === 'telegram')) {
                console.log(`[DailyAutomation] Processing user TG: ${user.email} (${user.telegram_chat_id})`);
                const result = await sendTelegramPhoto(user.telegram_chat_id, mapUrl, finalCaption, env);
                if (result.success) {
                    sentToAnyChannel = true;
                    console.log(`[DailyAutomation] ✅ TG Sent successfully to ${user.telegram_chat_id}`);
                    await supabase.from('notification_logs').insert({
                        type: 'telegram',
                        recipient: user.telegram_chat_id,
                        alert_id: `daily-forecast-${dateStr.replace(/\//g, '-')}`,
                        user_id: user.id
                    });
                } else {
                    console.warn(`[DailyAutomation] ❌ TG Failed for ${user.telegram_chat_id}: ${result.message}`);
                }
            }

            if (!user.phone && !user.telegram_chat_id) {
                console.log(`[DailyAutomation] ⚠️ User ${user.email} has no phone number or telegram chat ID.`);
            } else if (sentToAnyChannel) {
                sentCount++;
            }
        }

        console.log(`[DailyAutomation] Finished distribution. Total sent: ${sentCount}/${users.length}`);
        return { success: true, count: sentCount };

    } catch (err: any) {
        const msg = err.message || String(err);
        console.error("[DailyAutomation] FATAL Error in batch processing:", msg);
        return { success: false, message: msg };
    }
}

/**
 * Legacy sender for Evolution API (v1 or v2)
 */
async function sendWhatsAppMessageLegacy(phone: string, text: string, env: Env): Promise<{ success: boolean, message: string }> {
    const serverUrl = env.WHATSAPP_SERVER_URL?.trim();
    const apiKey = env.WHATSAPP_API_KEY?.trim();

    if (!serverUrl || !apiKey) {
        return { success: false, message: "Missing WhatsApp configuration (both Green API and Legacy)." };
    }

    // Validar formato español: 34 seguido de 9 dígitos comenzando por 6, 7, 8 o 9
    let phoneClean = phone.replace(/\s/g, '');
    if (!phoneClean.startsWith('34') && phoneClean.length === 9) {
        phoneClean = '34' + phoneClean;
    }

    try {
        const keyRedacted = `${apiKey.substring(0, 4)}...${apiKey.substring(apiKey.length - 4)}`;
        console.log(`[WhatsApp-Legacy] Sending to ${serverUrl} with Key: ${keyRedacted}`);

        let fetchUrl = serverUrl;
        const ipMatch = fetchUrl.match(/^(https?:\/\/)(\d+\.\d+\.\d+\.\d+)(:\d+)?(.*)$/);
        if (ipMatch) {
            fetchUrl = `${ipMatch[1]}${ipMatch[2]}.nip.io${ipMatch[3] || ''}${ipMatch[4] || ''}`;
        }

        const resp = await fetch(fetchUrl, {
            method: 'POST',
            headers: {
                'accept': 'application/json',
                'Content-Type': 'application/json',
                'apikey': apiKey
            },
            body: JSON.stringify({
                number: phoneClean,
                text: text
            })
        });

        if (resp.ok) {
            return { success: true, message: "WhatsApp sent (legacy)." };
        } else {
            return { success: false, message: `Legacy server returned ${resp.status}` };
        }
    } catch (waErr: any) {
        return { success: false, message: `Legacy fetch error: ${waErr.message}` };
    }
}

async function sendDailySummary(env: Env): Promise<{ success: boolean, message: string }> {
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

    // 1. Get stats for "today" in Madrid (midnight to 23:59:59)
    const now = new Date();
    const madridDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(now); // YYYY-MM-DD

    // Helper to calculate timezone offset at a specific instant
    const getMadridOffsetMs = (date: Date): number => {
        const parts = new Intl.DateTimeFormat('en-US', {
            timeZone: 'Europe/Madrid',
            year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', second: '2-digit',
            hour12: false
        }).formatToParts(date);
        
        const getVal = (type: Intl.DateTimeFormatPartTypes) => parts.find(p => p.type === type)!.value;
        const localAsUtc = new Date(`${getVal('year')}-${getVal('month')}-${getVal('day')}T${getVal('hour')}:${getVal('minute')}:${getVal('second')}Z`);
        return localAsUtc.getTime() - date.getTime();
    };

    const guessStart = new Date(`${madridDate}T00:00:00Z`);
    const startOfDay = new Date(guessStart.getTime() - getMadridOffsetMs(guessStart)).toISOString();

    const guessEnd = new Date(`${madridDate}T23:59:59Z`);
    const endOfDay = new Date(guessEnd.getTime() - getMadridOffsetMs(guessEnd)).toISOString();

    // Notification counts
    const { data: logs, error: logError } = await supabase
        .from('notification_logs')
        .select('type')
        .gte('created_at', startOfDay)
        .lte('created_at', endOfDay);

    if (logError) return { success: false, message: `Error fetching logs: ${logError.message}` };

    const emailCount = logs.filter(l => l.type === 'email').length;
    const telegramCount = logs.filter(l => l.type === 'telegram').length;

    // New users
    const { data: newUsers, error: userError } = await supabase
        .from('users')
        .select('email, created_at')
        .gte('created_at', startOfDay)
        .lte('created_at', endOfDay);

    if (userError) return { success: false, message: `Error fetching users: ${userError.message}` };

    // Format Report
    const userDetails = newUsers.length > 0
        ? newUsers.map(u => `- ${u.email} (${new Date(u.created_at).toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid' })})`).join('\n')
        : "No hubo nuevas altas hoy.";

    const reportHtml = maPage(`Informe Diario ${madridDate}`, `
        <h1 class="ma-h1" style="margin:0 0 8px;font-size:24px;font-weight:700;color:#1e293b;letter-spacing:-0.5px;line-height:1.3;">📊 Informe Diario de Actividad</h1>
        <p style="margin:0 0 20px;font-size:15px;color:#1e293b;line-height:1.65;">Resumen del día <strong>${madridDate}</strong>:</p>

        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px;">
            <tr>
                <td width="50%" style="padding:0 6px 0 0;vertical-align:top;">
                    <div style="background:#eff6ff;border:1px solid #dbeafe;border-radius:12px;padding:16px;text-align:center;">
                        <div style="font-size:26px;line-height:1.2;">✉️</div>
                        <div style="font-size:22px;font-weight:700;color:#003f87;margin-top:4px;">${emailCount}</div>
                        <div style="font-size:12.5px;font-weight:600;color:#64748b;">Emails</div>
                    </div>
                </td>
                <td width="50%" style="padding:0 0 0 6px;vertical-align:top;">
                    <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:16px;text-align:center;">
                        <div style="font-size:26px;line-height:1.2;">📢</div>
                        <div style="font-size:22px;font-weight:700;color:#003f87;margin-top:4px;">${telegramCount}</div>
                        <div style="font-size:12.5px;font-weight:600;color:#64748b;">Telegram</div>
                    </div>
                </td>
            </tr>
        </table>

        <h2 style="margin:0 0 10px;font-size:16px;font-weight:700;color:#1e293b;border-bottom:1px solid #e2e8f0;padding-bottom:8px;">👤 Nuevas Altas (${newUsers.length})</h2>
        <pre style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px 16px;white-space:pre-wrap;font-size:13.5px;color:#334155;line-height:1.6;margin:0;font-family:${MA_FONT};">${maEscape(userDetails)}</pre>

        <p style="color:#94a3b8;font-size:12.5px;margin:22px 0 0;">Generado automáticamente por MeteoAlerta Service.</p>
    `, { appUrl: 'https://alertasmeteo.vercel.app' })

    // Send Email
    const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: { user: env.GMAIL_USER, pass: env.GMAIL_PASS }
    });

    try {
        const textBody = `📊 Alertas Meteo: Resumen Diario ${madridDate}\n\nEl resumen diario de estadísticas está listo. Por favor, abre este correo en un cliente compatible con HTML para ver el informe detallado de las alertas.`;
        await transporter.sendMail({
            from: `"MeteoAlerta" <${env.GMAIL_USER}>`,
            to: "ochentainueve@gmail.com",
            subject: `📊 Alertas Meteo: Resumen Diario ${madridDate}`,
            html: reportHtml,
            text: textBody
        });
        return { success: true, message: "Summary sent." };
    } catch (err: any) {
        return { success: false, message: `SMTP error: ${err.message}` };
    }
}

// Map AEMET region keywords to rough [longitude, latitude] for mapping
const REGION_COORDS: Record<string, [number, number]> = {
    'madrid': [-3.7038, 40.4168],
    'barcelona': [2.1734, 41.3851],
    'valencia': [-0.3774, 39.4699],
    'alicante': [-0.4810, 38.3452],
    'murcia': [-1.1307, 37.9922],
    'andalucía': [-4.7794, 37.3828],
    'sevilla': [-5.9845, 37.3891],
    'málaga': [-4.4214, 36.7213],
    'cádiz': [-6.2886, 36.5271],
    'aragon': [-0.8891, 41.6488],
    'zaragoza': [-0.8891, 41.6488],
    'mallorca': [3.0176, 39.6953],
    'castilla y león': [-4.3976, 41.8375],
    'castilla-la mancha': [-3.0, 39.0],
    'ciudad real': [-3.9272, 38.9863],
    'canarias': [-16.6291, 28.2916],
    'galicia': [-8.1339, 42.5751],
    'asturias': [-5.8593, 43.3614],
    'cantabria': [-3.9878, 43.1828],
    'país vasco': [-2.5, 43.0],
    'navarra': [-1.6761, 42.6954],
    'la rioja': [-2.5396, 42.2871],
    'extremadura': [-6.1, 39.2],
};

function getApproximateCoord(areaDesc: string): [number, number] | null {
    const lowerDesc = areaDesc.toLowerCase();
    for (const [key, coords] of Object.entries(REGION_COORDS)) {
        if (lowerDesc.includes(key)) return coords;
    }
    return null;
}

async function sendTestMapEmail(testEmail: string, origin: string, env: Env): Promise<{ success: boolean, message: string }> {
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

    // Fetch currently active alerts
    const now = new Date().toISOString();
    const { data: alerts, error } = await supabase
        .from('weather_alerts')
        .select('severity, area_desc, expires, raw_json')
        .gt('expires', now);

    if (error) return { success: false, message: `DB error: ${error.message}` };

    // Use the proxy endpoint to avoid email client URL length limits
    const mapUrl = `${origin}/map-image.png?v=${Date.now()}`;

    console.log(`Using Proxy Map URL: ${mapUrl}`);

    const reportHtml = maPage('Mapa de Alertas AEMET', `
        <h1 class="ma-h1" style="margin:0 0 8px;font-size:24px;font-weight:700;color:#1e293b;letter-spacing:-0.5px;line-height:1.3;">🗺️ Mapa de Alertas AEMET</h1>
        <p style="margin:0 0 16px;font-size:15px;color:#1e293b;line-height:1.65;">Hay <strong>${alerts?.length || 0}</strong> alertas activas en este momento.</p>

        <div style="text-align:center;margin:0 0 18px;">
            <img src="${mapUrl}&v=${Date.now()}" alt="Mapa de Alertas España" style="max-width:100%;border-radius:12px;border:1px solid #e2e8f0;" />
        </div>

        <div style="margin:0 0 4px;">
            ${maPill('🔴 Rojo (Extremo)', '#fee2e2', '#b91c1c')}
            ${maPill('🟠 Naranja (Importante)', '#ffedd5', '#c2410c')}
            ${maPill('🟡 Amarillo (Moderado)', '#fef9c3', '#a16207')}
        </div>

        ${maButton('https://alertasmeteo.vercel.app/', 'Ver mapa interactivo en vivo')}

        <p style="color:#94a3b8;font-size:12.5px;margin:16px 0 0;line-height:1.6;">Nota: las ubicaciones en el mapa son representaciones aproximadas por provincia o comunidad autónoma de la alerta original.</p>
    `, { appUrl: 'https://alertasmeteo.vercel.app' })

    const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: { user: env.GMAIL_USER, pass: env.GMAIL_PASS }
    });

    try {
        const textBody = `🗺️ Test: Mapa de Alertas AEMET\n\nEl mapa de alertas se ha generado correctamente. Por favor, abre este correo en un cliente compatible con HTML para ver el mapa de alertas.\n\nEnlace al mapa: https://alertasmeteo.vercel.app/`;
        await transporter.sendMail({
            from: `"MeteoAlerta" <${env.GMAIL_USER}>`,
            to: testEmail,
            subject: `🗺️ Test: Mapa de Alertas AEMET`,
            html: reportHtml,
            text: textBody
        });
        return { success: true, message: "Map email sent." };
    } catch (err: any) {
        return { success: false, message: `SMTP error: ${err.message}` };
    }
}



// --- Helper for Google Polyline Encoding to save URL space ---
function encodePolyline(points: [number, number][]): string {
    let result = '';
    let lastLat = 0, lastLon = 0;
    for (const point of points) {
        const lat = Math.round(point[0] * 1e5);
        const lon = Math.round(point[1] * 1e5);
        result += encodeSigned(lat - lastLat) + encodeSigned(lon - lastLon);
        lastLat = lat;
        lastLon = lon;
    }
    return result;
}

function encodeSigned(value: number): string {
    let v = value < 0 ? ~(value << 1) : value << 1;
    let res = '';
    while (v >= 0x20) {
        res += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
        v >>= 5;
    }
    res += String.fromCharCode(v + 63);
    return res;
}

function generateAlertMapUrl(alerts: any[], apiKey: string): string {
    // Case-insensitive filtering and sorting
    const filteredAlerts = alerts.filter(a => {
        const s = (a.severity || "").toLowerCase();
        return s === "moderate" || s === "severe" || s === "extreme";
    });

    const levels: Record<string, number> = { "moderate": 1, "severe": 2, "extreme": 3 };
    const sortedAlerts = [...filteredAlerts].sort((a, b) =>
        (levels[(b.severity || "").toLowerCase()] || 0) - (levels[(a.severity || "").toLowerCase()] || 0)
    );

    const MAX_URL = 8192;

    // Improved Dark Style (Leaflet-like)
    const darkStyle = '&style=feature:all|element:labels|visibility:off' +
        '&style=feature:landscape|element:geometry|color:0x1a1c1d' +
        '&style=feature:water|element:geometry|color:0x000000' +
        '&style=feature:administrative|element:geometry.stroke|color:0x444444';

    // Base URL. Omit center and zoom if we have paths to allow auto-fitting.
    let baseUrl = "https://maps.googleapis.com/maps/api/staticmap?size=800x600&maptype=roadmap&language=es&key=" + apiKey + darkStyle;

    // If no alerts, fallback to a global view of Spain
    if (sortedAlerts.length === 0) {
        baseUrl += "&center=40,-3&zoom=5";
    }

    let mapUrl = baseUrl;
    const processedPolys = new Set<string>();

    for (const alert of sortedAlerts) {
        const s = (alert.severity || "").toLowerCase();
        let color = s === "extreme" ? "ef4444" : (s === "severe" ? "f97316" : "eab308");
        const isSevere = s === "extreme" || s === "severe";
        // Reduce max points drastically to fit more polygons into the 8192 URL limit
        const maxPoints = isSevere ? 15 : 8;

        const polyData = alert.raw_json?.polygons || (alert.raw_json?.polygon ? [alert.raw_json.polygon] : []);

        for (const rawPoly of polyData) {
            if (processedPolys.has(rawPoly)) continue;
            processedPolys.add(rawPoly);

            const pointsRaw = rawPoly.split(/[\s\n]+/);
            const step = Math.max(1, Math.floor(pointsRaw.length / maxPoints));
            const coords: [number, number][] = [];

            for (let i = 0; i < pointsRaw.length; i += step) {
                const parts = pointsRaw[i].split(",");
                if (parts.length === 2) {
                    const lat = parseFloat(parts[0]);
                    const lon = parseFloat(parts[1]);
                    if (!isNaN(lat) && !isNaN(lon)) coords.push([lat, lon]);
                }
                if (coords.length >= maxPoints) break;
            }

            if (coords.length > 0 && (Math.abs(coords[0][0] - coords[coords.length - 1][0]) > 0.0001 || Math.abs(coords[0][1] - coords[coords.length - 1][1]) > 0.0001)) {
                coords.push(coords[0]);
            }

            if (coords.length >= 3) {
                const encoded = encodePolyline(coords);
                const pathParam = "&path=color:0x" + color + "ff|fillcolor:0x" + color + "88|weight:1|enc:" + encoded;

                if (mapUrl.length + pathParam.length < MAX_URL) {
                    mapUrl += pathParam;
                } else {
                    return mapUrl;
                }
            }
        }
    }
    return mapUrl;
}

// --- Helper: Fetch with configurable retries for AEMET API ---
async function fetchWithRetry(url: string, options: any, env: Env, maxRetries: number = 3): Promise<Response> {
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
    
    // Fetch retry delay from config (default to 2 seconds)
    let delaySeconds = 2;
    try {
        const { data } = await supabase.from('app_config').select('value').eq('key', 'aemet_retry_delay_seconds').single();
        if (data && data.value) {
            delaySeconds = parseInt(data.value, 10);
        }
    } catch (e) {}

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
            const resp = await fetch(url, options);
            // 429 is Too Many Requests
            if (resp.status === 429 && attempt < maxRetries) {
                console.warn(`[AEMET Retry] Attempt ${attempt} returned 429. Retrying in ${delaySeconds} seconds...`);
                await new Promise(resolve => setTimeout(resolve, delaySeconds * 1000));
                continue;
            }
            return resp;
        } catch (err: any) {
            if (attempt === maxRetries) throw err;
            console.warn(`[AEMET Retry] Attempt ${attempt} failed: ${err.message}. Retrying in ${delaySeconds} seconds...`);
            await new Promise(resolve => setTimeout(resolve, delaySeconds * 1000));
        }
    }
    throw new Error("Failed after maximum retries");
}

async function fetchAemetFullPrediction(env: Env): Promise<string> {
    const url = 'https://opendata.aemet.es/opendata/api/prediccion/nacional/hoy';
    const resp = await fetchWithRetry(url, {
        headers: { 'api_key': env.AEMET_API_KEY || '' }
    }, env);
    if (!resp.ok) throw new Error(`AEMET API error: ${resp.statusText}`);
    const meta: any = await resp.json();
    if (!meta.datos) throw new Error("AEMET API: No data URL found");

    const dataResp = await fetchWithRetry(meta.datos, {}, env);
    if (!dataResp.ok) throw new Error(`AEMET Data download error: ${dataResp.statusText}`);

    const buffer = await dataResp.arrayBuffer();
    const decoder = new TextDecoder('iso-8859-15');
    return decoder.decode(buffer);
}

async function getActiveAlertsMapUrl(env: Env): Promise<string> {
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
    const now = new Date().toISOString();
    const { data: alerts } = await supabase
        .from('weather_alerts')
        .select('severity, area_desc, expires, raw_json')
        .gt('expires', now);

    return generateAlertMapUrl(alerts || [], env.GOOGLE_MAPS_API_KEY || "");
}

async function getTwitterPredictionText(env: Env, baseUrl: string): Promise<{ success: boolean, text?: string, message?: string }> {
    try {
        const fullText = await fetchAemetFullPrediction(env);

        // Extract Section A
        const aStartMatch = fullText.match(/A\.- FENÃ“MENOS SIGNIFICATIVOS/i);
        let fenomenos = "";
        if (aStartMatch && aStartMatch.index !== undefined) {
            const relevantPart = fullText.slice(aStartMatch.index);
            const bPartSplit = relevantPart.split(/B\.- PREDICCIÃ“N/i);
            fenomenos = bPartSplit[0].replace(/^A\.- FENÃ“MENOS SIGNIFICATIVOS\s*/i, '').trim().replace(/\s+/g, ' ');
        } else {
            fenomenos = fullText.slice(0, 200).replace(/\s+/g, ' ') + "...";
        }

        const dateStr = new Date().toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });

        const header = `Fecha: ${dateStr}\n\n`;
        const footer = `\n\n#AEMET #EspaÃ±a`;
        const link = `\nðŸŒ alertasmeteo.vercel.app`;

        const reservedLen = header.length + footer.length + link.length + 5;
        const maxContent = 280 - (reservedLen + 23); // Links consume 23 chars in Twitter

        let finalText = fenomenos;
        if (finalText.length > maxContent) {
            finalText = finalText.slice(0, maxContent) + "...";
        }

        const finalTweet = header + finalText + footer + link;
        return { success: true, text: finalTweet };


    } catch (err: any) {
        return { success: false, message: err.message };
    }
}

// --- Native OAuth 1.0a implementation using Web Crypto API (Cloudflare Workers compatible) ---

function oauthPercentEncode(str: string): string {
    return encodeURIComponent(str)
        .replace(/!/g, '%21').replace(/'/g, '%27').replace(/\(/g, '%28')
        .replace(/\)/g, '%29').replace(/\*/g, '%2A');
}

async function oauthHmacSha1(key: string, data: string): Promise<string> {
    const enc = new TextEncoder();
    const cryptoKey = await crypto.subtle.importKey(
        'raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']
    );
    const signature = await crypto.subtle.sign('HMAC', cryptoKey, enc.encode(data));
    return btoa(String.fromCharCode(...new Uint8Array(signature)));
}

async function buildOAuthHeader(
    method: string, url: string, consumerKey: string, consumerSecret: string,
    accessToken: string, accessTokenSecret: string
): Promise<string> {
    const oauthParams: Record<string, string> = {
        oauth_consumer_key: consumerKey,
        oauth_nonce: crypto.randomUUID().replace(/-/g, ''),
        oauth_signature_method: 'HMAC-SHA1',
        oauth_timestamp: Math.floor(Date.now() / 1000).toString(),
        oauth_token: accessToken,
        oauth_version: '1.0'
    };

    // Build parameter string (sorted alphabetically)
    const paramStr = Object.keys(oauthParams)
        .sort()
        .map(k => `${oauthPercentEncode(k)}=${oauthPercentEncode(oauthParams[k])}`)
        .join('&');

    // Build signature base string
    const signingKey = `${oauthPercentEncode(consumerSecret)}&${oauthPercentEncode(accessTokenSecret)}`;
    const baseStr = `${method.toUpperCase()}&${oauthPercentEncode(url)}&${oauthPercentEncode(paramStr)}`;

    const signature = await oauthHmacSha1(signingKey, baseStr);
    oauthParams['oauth_signature'] = signature;

    // Build Authorization header
    const headerValue = 'OAuth ' + Object.keys(oauthParams)
        .sort()
        .map(k => `${oauthPercentEncode(k)}="${oauthPercentEncode(oauthParams[k])}"`)
        .join(', ');

    return headerValue;
}

async function postTweetToX(text: string, env: Env): Promise<{ success: boolean, tweetId?: string, error?: string }> {
    try {
        const url = 'https://api.twitter.com/2/tweets';
        const method = 'POST';

        const authHeader = await buildOAuthHeader(
            method, url,
            env.TWITTER_API_KEY || '',
            env.TWITTER_API_SECRET || '',
            env.TWITTER_ACCESS_TOKEN || '',
            env.TWITTER_ACCESS_SECRET || ''
        );

        const response = await fetch(url, {
            method,
            headers: {
                'Authorization': authHeader,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ text })
        });

        if (response.ok) {
            const result: any = await response.json();
            return { success: true, tweetId: result?.data?.id };
        } else {
            const errText = await response.text();
            console.error(`[X-API] Error response ${response.status}: ${errText}`);
            return { success: false, error: `API status ${response.status}: ${errText}` };
        }
    } catch (e: any) {
        console.error(`[X-API] Exception: ${e.message}`);
        return { success: false, error: e.message };
    }
}

// --- Make.com webhook posting (free alternative to direct Twitter API) ---
async function postTweetViaWebhook(text: string, webhookUrl: string): Promise<{ success: boolean, error?: string }> {
    try {
        const response = await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text })
        });

        if (response.ok) {
            console.log(`[Make.com] Tweet sent via webhook successfully`);
            return { success: true };
        } else {
            const errText = await response.text();
            console.error(`[Make.com] Webhook error ${response.status}: ${errText}`);
            return { success: false, error: `HTTP ${response.status}: ${errText}` };
        }
    } catch (e: any) {
        console.error(`[Make.com] Exception: ${e.message}`);
        return { success: false, error: e.message };
    }
}

// --- Web Push Notifications ---
async function sendPushNotifications(alerts: any[], env: Env, supabase: any) {
    if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
        console.warn('[Push] VAPID keys not configured, skipping push notifications.');
        return;
    }

    try {
        // Fetch all active push subscriptions
        const { data: subscriptions, error } = await supabase
            .from('push_subscriptions')
            .select('endpoint, p256dh, auth');

        if (error || !subscriptions || subscriptions.length === 0) {
            console.log('[Push] No push subscriptions found.');
            return;
        }

        console.log(`[Push] Sending to ${subscriptions.length} subscriptions for ${alerts.length} new alerts.`);

        // Build notification payload from the most severe alert
        const severityOrder: Record<string, number> = { Extreme: 4, Severe: 3, Moderate: 2, Minor: 1 };
        const topAlert = [...alerts].sort((a, b) =>
            (severityOrder[b.severity] || 0) - (severityOrder[a.severity] || 0)
        )[0];

        const severityLabel: Record<string, string> = {
            Extreme: 'Nivel Rojo',
            Severe: 'Nivel Naranja',
            Moderate: 'Nivel Amarillo',
            Minor: 'Nivel Verde'
        };

        const severityEmoji: Record<string, string> = {
            Extreme: '🔴',
            Severe: '🟠',
            Moderate: '🟡',
            Minor: '🟢'
        };

        const label = severityLabel[topAlert.severity] || 'Aviso meteorológico';
        const emoji = severityEmoji[topAlert.severity] || '⚠️';
        const title = alerts.length === 1
            ? `${emoji} Aviso AEMET — ${label}`
            : `${emoji} ${alerts.length} nuevos avisos AEMET`;

        const body = alerts.length === 1
            ? `${topAlert.event} en ${topAlert.area_desc}. Vigente hasta ${new Date(topAlert.expires).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' })}.`
            : `${topAlert.event} en ${topAlert.area_desc} y ${alerts.length - 1} más. Pulsa para ver el mapa.`;

        const payload = JSON.stringify({
            title,
            body,
            icon: '/icons/icon-192x192.png',
            badge: '/icons/icon-72x72.png',
            tag: 'aemet-alert',
            renotify: true,
            data: { url: '/' }
        });

        // Send push to each subscription
        let successCount = 0;
        const expiredEndpoints: string[] = [];

        for (const sub of subscriptions) {
            const pushSubscription = {
                endpoint: sub.endpoint,
                keys: {
                    p256dh: sub.p256dh,
                    auth: sub.auth
                }
            };

            try {
                const pushMessage = {
                    data: {
                        title,
                        body,
                        icon: '/icons/icon-192x192.png',
                        badge: '/icons/icon-72x72.png',
                        tag: 'aemet-alert',
                        renotify: true,
                        data: { url: '/' }
                    }
                };
                const pushSub = {
                    endpoint: sub.endpoint,
                    expirationTime: null,
                    keys: { auth: sub.auth, p256dh: sub.p256dh }
                };
                const vapid = {
                    subject: 'mailto:' + env.GMAIL_USER,
                    publicKey: env.VAPID_PUBLIC_KEY,
                    privateKey: env.VAPID_PRIVATE_KEY
                };

                const { headers: pushHeaders, method: pushMethod, body: pushBody } = await buildPushPayload(pushMessage, pushSub, vapid);

                const res = await fetch(sub.endpoint, { method: pushMethod, headers: pushHeaders, body: pushBody });

                if (res.ok) {
                    successCount++;
                } else {
                    console.error(`[Push] Server returned status ${res.status} for ${sub.endpoint.substring(0, 60)}...`);
                    if (res.status === 410 || res.status === 404) {
                        console.log(`[Push] Expired subscription, removing: ${sub.endpoint.substring(0, 60)}...`);
                        expiredEndpoints.push(sub.endpoint);
                    }
                }
            } catch (pushErr: any) {
                console.error(`[Push] Error sending to ${sub.endpoint.substring(0, 60)}...: ${pushErr.message}`);
            }
        }

        // Cleanup expired subscriptions
        if (expiredEndpoints.length > 0) {
            await supabase.from('push_subscriptions').delete().in('endpoint', expiredEndpoints);
            console.log(`[Push] Removed ${expiredEndpoints.length} expired subscriptions.`);
        }

        console.log(`[Push] Sent ${successCount}/${subscriptions.length} push notifications successfully.`);
    } catch (e: any) {
        console.error(`[Push] Fatal error in sendPushNotifications: ${e.message}`);
    }
}
