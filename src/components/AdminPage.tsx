import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import type { ReactNode, FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { motion, AnimatePresence } from 'framer-motion';
import { Link } from 'react-router-dom';
import { AdminMap } from './AdminMap';
import type { MapPoint } from './AdminMap';
import { HealthBadge, BarChart, DonutChart } from './AdminWidgets';
import type { BarPoint } from './AdminWidgets';
import { useDarkMode } from '../hooks/useDarkMode';
import { useModalFocus } from '../hooks/useModalFocus';
import { ConfirmDialog } from './admin/ConfirmDialog';
import type { ConfirmRequest } from './admin/ConfirmDialog';
import { STAT_GRAD, SERVICE_HEX, ADMIN_HEX } from '../theme/admin';

// Módulos del panel (refactor C1): tipos, helpers y UI reutilizable
import type {
    AdminUser, AdminStats, WorkerUser, WeatherAlert, NotifLog, PostalMapping,
    WStats, LStats, AuditEntry, ServiceHealth, CoverageInfo, Tab, ZoneGap,
} from './admin/types';
import { TOKEN_KEY, ADMIN_USER_KEY, ADMIN_TS_KEY, ADMIN_WARNED_KEY, GAPS_SNAPSHOT_KEY, TOTAL_POSTAL_PAGES } from './admin/types';
import {
    parseV, fmtDT, fmtD, rel, expiresSoon, parseHours, parseLevels, parseAudit,
    dayKey, weekStart, downloadCsv, sev, ch, normalizeZone, alertZoneKeys, extractFnError,
    gapZones, newGapKeys, orphanZones,
} from './admin/helpers';
import {
    BTN, inputCls, StatCard, Card, Loading, Empty, SearchBox, Field, StatChip, ConfigBlock,
} from './admin/AdminUi';
import { TestSection, TestCard } from './admin/TestUi';
import { CiStatus, CI_CACHE_KEY } from './admin/CiStatus';
import { useTestSelects } from './admin/useTestSelects';
import { DataTable } from './admin/DataTable';
import { RecipientPreview } from './admin/RecipientPreview';
import { PostalTools } from './admin/PostalTools';
import { AdminManual } from './admin/AdminManual';

/* ══════════════ PÁGINA ADMIN ══════════════ */

/** Reloj de Madrid en vivo, aislado: evita re-renderizar el panel entero cada segundo. */
const MadridClock = () => {
    const [t, setT] = useState('--:--:--');
    useEffect(() => {
        const fmt = new Intl.DateTimeFormat('es-ES', {
            timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
        });
        const tick = () => setT(fmt.format(new Date()));
        tick();
        const iv = window.setInterval(tick, 1000);
        return () => window.clearInterval(iv);
    }, []);
    return <span className="font-mono">{t}</span>;
};

export const AdminPage = () => {
    const [token, setToken] = useState<string | null>(() => sessionStorage.getItem(TOKEN_KEY));
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [loginLoading, setLoginLoading] = useState(false);
    const [loginError, setLoginError] = useState<string | null>(null);

    // Modo oscuro: mismo hook/clave que la app (la clase .dark va en <html>)
    const { dark: darkMode, toggle: toggleDarkMode } = useDarkMode();

    const [tab, setTab] = useState<Tab>('panel');
    // Pestañas ya cargadas con marca de tiempo: el TTL evita servir datos
    // caducos al re-entrar en una pestaña (antes era un Set que nunca expiraba).
    const loaded = useRef<Map<string, number>>(new Map());
    // Cargas en curso: evita peticiones duplicadas (auto-refresco solapado,
    // doble lanzamiento desde el buscador global, CP descargándose 2 veces…)
    const inFlight = useRef<Set<string>>(new Set());
    const LOADED_TTL = 5 * 60 * 1000;
    const LOADED_TTL_POSTAL = 10 * 60 * 1000; // la base de CP son 38 páginas
    const isFresh = (key: string) => {
        const t = loaded.current.get(key);
        if (t === undefined) return false;
        return Date.now() - t < (key === 'postal' ? LOADED_TTL_POSTAL : LOADED_TTL);
    };
    const markLoaded = (key: string) => { loaded.current.set(key, Date.now()); };
    const beginLoad = (key: string) => {
        if (inFlight.current.has(key)) return false;
        inFlight.current.add(key);
        return true;
    };
    const endLoad = (key: string) => { inFlight.current.delete(key); };
    const [toast, setToast] = useState<{ type: 'ok' | 'err' | 'warn'; msg: string } | null>(null);

    // Panel
    const [panelLoading, setPanelLoading] = useState(false);
    const [panelError, setPanelError] = useState<string | null>(null);

    // Usuarios
    const [users, setUsers] = useState<AdminUser[]>([]);
    const [stats, setStats] = useState<AdminStats | null>(null);
    const [usersLoading, setUsersLoading] = useState(false);
    const [usersError, setUsersError] = useState<string | null>(null);
    const [search, setSearch] = useState('');

    // Alertas
    const [alerts, setAlerts] = useState<WeatherAlert[]>([]);
    const [wStats, setWStats] = useState<WStats>({ extreme: 0, severe: 0, moderate: 0, minor: 0, total: 0 });
    const [alertsLoading, setAlertsLoading] = useState(false);
    // Error de carga visible en la pestaña (antes solo toast: la tabla seguía
    // enseñando "Sin resultados" como si la consulta hubiera ido bien)
    const [weatherError, setWeatherError] = useState<string | null>(null);
    const [wForm, setWForm] = useState({ severity: '', area: '', active: 'true', limit: '100' });
    const [openAlert, setOpenAlert] = useState<string | null>(null);
    // Búsqueda libre + paginación local de la lista de alertas (filas en acordeón)
    const [alertQuery, setAlertQuery] = useState('');
    const [alertLimit, setAlertLimit] = useState(20);

    // Logs
    const [logs, setLogs] = useState<NotifLog[]>([]);
    const [lStats, setLStats] = useState<LStats>({ email: 0, telegram: 0, push: 0, total: 0 });
    const [logsLoading, setLogsLoading] = useState(false);
    const [logsError, setLogsError] = useState<string | null>(null);
    const [lForm, setLForm] = useState({ type: '', from: '', to: '', limit: '100' });

    // Mapa
    const [mapAlerts, setMapAlerts] = useState<WeatherAlert[]>([]);
    const [mapLoading, setMapLoading] = useState(false);
    const [mapError, setMapError] = useState<string | null>(null);

    // Inventario proactivo de zonas AEMET sin CP (brechas de cobertura)
    const [gapActive, setGapActive] = useState<WeatherAlert[]>([]);
    const [gapArchived, setGapArchived] = useState<WeatherAlert[]>([]);
    const [gapsLoading, setGapsLoading] = useState(false);
    const [gapsError, setGapsError] = useState<string | null>(null);
    const [gapSearch, setGapSearch] = useState('');

    // Códigos postales
    const [postal, setPostal] = useState<PostalMapping[]>([]);
    const [postalProgress, setPostalProgress] = useState({ done: 0, loading: false });
    const [postalFailed, setPostalFailed] = useState(0);
    const [postalSearch, setPostalSearch] = useState('');
    const [postalModal, setPostalModal] = useState<{ cp: string; zone: string; prov: string; isNew: boolean; customZone?: boolean } | null>(null);
    const [postalSaving, setPostalSaving] = useState(false);

    // Config
    const [cfg, setCfg] = useState<Record<string, string>>({});
    const [cfgLoading, setCfgLoading] = useState(false);
    // Si la carga falla y `cfg` queda vacío, NO se pinta el formulario:
    // parecerían valores reales los del estado por defecto
    const [cfgError, setCfgError] = useState<string | null>(null);
    // Campos del borrador con cambios sin guardar (bloquean el auto-refresco)
    const [dirtyFields, setDirtyFields] = useState<Set<string>>(new Set());
    const [savingBlock, setSavingBlock] = useState<string | null>(null);
    const dirtyRef = useRef(false);
    useEffect(() => { dirtyRef.current = dirtyFields.size > 0; }, [dirtyFields]);
    const markDirty = (f: string) => setDirtyFields(prev => { const n = new Set(prev); n.add(f); return n; });
    const clearDirty = (fs: string[]) => setDirtyFields(prev => { const n = new Set(prev); fs.forEach(f => n.delete(f)); return n; });

    // Tests
    const [testResult, setTestResult] = useState<Record<string, { loading: boolean; ok?: boolean; msg: string }>>({});
    const [workerLoading, setWorkerLoading] = useState(false);
    const [workerError, setWorkerError] = useState<string | null>(null);
    const [workerAlerts, setWorkerAlerts] = useState<WeatherAlert[]>([]);
    const [workerUsers, setWorkerUsers] = useState<WorkerUser[]>([]);
    const [nationalPrediction, setNationalPrediction] = useState<string>('Cargando...');

    // Tendencias (30 días) + ficha de usuario + buscador global
    const [logs30, setLogs30] = useState<NotifLog[]>([]);
    const [selUser, setSelUser] = useState<AdminUser | null>(null);
    const [userFilter, setUserFilter] = useState<'all' | 'verified' | 'unverified' | 'withcp' | 'nocp'>('all');
    const [userProv, setUserProv] = useState('');
    const [gSearch, setGSearch] = useState('');
    const [gOpen, setGOpen] = useState(false);

    // A2 · auto-refresco del panel (cada 2 min mientras la pestaña está visible)
    const [autoRefresh, setAutoRefresh] = useState(true);
    const [lastRefresh, setLastRefresh] = useState<Date | null>(null);

    // A1 · preview de destinatarios de una alerta
    const [previewAlert, setPreviewAlert] = useState<WeatherAlert | null>(null);

    // C2 · borrador editable de la configuración (sin getElementById)
    const [cfgDraft, setCfgDraft] = useState({
        tgHours: '', tgLevels: ['red', 'orange'] as string[], twHours: '',
        aemetInterval: '15', aemetRetry: '2',
        dailyTime: '', supportEmail: '',
    });

    // C2 · selects controlados de la pestaña Tests
    const testSel = useTestSelects();

    // C2 · rellena el borrador de configuración a partir de los valores cargados
    const syncCfgDraft = (c: Record<string, string>) => setCfgDraft({
        tgHours: parseHours(c.telegram_summary_hours, [9, 17]).join(', '),
        tgLevels: parseLevels(c.telegram_summary_levels),
        twHours: parseHours(c.twitter_forecast_hours, [8, 20]).join(', '),
        aemetInterval: String(c.aemet_check_interval_minutes || '15'),
        aemetRetry: String(c.aemet_retry_delay_seconds || '2'),
        dailyTime: c.daily_forecast_time || '',
        supportEmail: c.support_email || '',
    });

    /* ── Confirmaciones estilizadas (sustituyen a window.confirm) ── */
    const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null);
    const askConfirm = (title: string, message: string, opts?: { confirmLabel?: string; danger?: boolean }) =>
        new Promise<boolean>(resolve => {
            setConfirmReq({
                title, message,
                confirmLabel: opts?.confirmLabel,
                danger: opts?.danger,
                resolve: ok => { setConfirmReq(null); resolve(ok); },
            });
        });

    /* ── Foco/Escape de los modales (useModalFocus) ── */
    const postalModalRef = useRef<HTMLDivElement>(null);
    const previewRef = useRef<HTMLDivElement>(null);
    const drawerRef = useRef<HTMLElement>(null);
    const closePostalModal = useCallback(() => setPostalModal(null), []);
    const closePreview = useCallback(() => setPreviewAlert(null), []);
    const closeDrawer = useCallback(() => setSelUser(null), []);
    useModalFocus(!!postalModal, closePostalModal, postalModalRef);
    useModalFocus(!!previewAlert, closePreview, previewRef);
    useModalFocus(!!selUser, closeDrawer, drawerRef);

    /* ── Manual del administrador (MANUAL_ADMIN.md dentro del panel) ── */
    const [manualOpen, setManualOpen] = useState(false);
    const closeManual = useCallback(() => setManualOpen(false), []);

    /** Envoltorio para tests que envían mensajes reales: pide confirmación antes. */
    const askThenRun = async (message: string, run: () => void, opts?: { title?: string; confirmLabel?: string }) => {
        const ok = await askConfirm(opts?.title || 'Envío real', message, { confirmLabel: opts?.confirmLabel || 'Enviar' });
        if (ok) run();
    };

    const notify = (type: 'ok' | 'err' | 'warn', msg: string) => {
        setToast({ type, msg });
        window.setTimeout(() => setToast(null), 3800);
    };

    useEffect(() => {
        if (token) { loaded.current.clear(); goto('panel', true); }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [token]);

    // Aviso de caducidad: el token HMAC del panel vive 12 h; avisamos 1 h antes
    useEffect(() => {
        if (!token) return undefined;
        const check = () => {
            const ts = Number(sessionStorage.getItem(ADMIN_TS_KEY) || 0);
            if (!ts) return;
            if (Date.now() - ts > 11 * 3600 * 1000 && !sessionStorage.getItem(ADMIN_WARNED_KEY)) {
                sessionStorage.setItem(ADMIN_WARNED_KEY, '1');
                notify('err', 'La sesión del panel caduca en ~1 hora. Guarda tu trabajo: podrás volver a entrar con tus credenciales.');
            }
        };
        check();
        const iv = window.setInterval(check, 5 * 60 * 1000);
        return () => window.clearInterval(iv);
    }, [token]);

    // A2 · auto-refresco: recarga la pestaña activa cada 2 min si la pestaña del
    // navegador está visible. Se salta cuando molestaría: mientras se escribe en
    // un campo, con un modal abierto, en Configuración con cambios sin guardar y
    // en Códigos Postales (descarga de 38 páginas ? solo manual).
    useEffect(() => {
        if (!token || !autoRefresh) return undefined;
        const refresh = () => {
            if (document.hidden) return;
            const ae = document.activeElement as HTMLElement | null;
            if (ae && ['INPUT', 'TEXTAREA', 'SELECT'].includes(ae.tagName)) return;
            if (postalModal || previewAlert || selUser || confirmReq) return;
            if (tab === 'codigos') return;
            if (tab === 'config' && dirtyRef.current) return;
            // Si la carga anterior sigue corriendo, nos saltamos este tick:
            // refrescar en paralelo duplicaba peticiones (p. ej. las 38 páginas de CP)
            if (inFlight.current.size > 0) return;
            goto(tab, true);
            setLastRefresh(new Date());
        };
        const iv = window.setInterval(refresh, 2 * 60 * 1000);
        const onVis = () => { if (!document.hidden) refresh(); };
        document.addEventListener('visibilitychange', onVis);
        return () => { window.clearInterval(iv); document.removeEventListener('visibilitychange', onVis); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [token, autoRefresh, tab, postalModal, previewAlert, selUser, confirmReq]);

    const invoke = async (fn: string, body: Record<string, unknown>) => {
        // Timeout de 30 s: si una Edge Function se cuelga, antes el spinner
        // quedaba eterno sin ningún mensaje
        let timer: ReturnType<typeof setTimeout> | undefined;
        const timeout = new Promise<never>((_, reject) => {
            timer = setTimeout(
                () => reject(new Error('La petición tardó demasiado (30 s): la función no responde. Inténtalo de nuevo.')),
                30_000,
            );
        });
        try {
            const { data, error, response } = await Promise.race([
                supabase.functions.invoke(fn, { body: { ...body, token } }),
                timeout,
            ]);

            // El cliente de Supabase resume los fallos HTTP como "non-2xx status code".
            // La Edge Function devuelve el motivo real en el body JSON → lo extraemos aquí.
            if (error) {
                const real = await extractFnError(response, error);
                if (real.sessionExpired) logout(real.message);
                throw new Error(real.message);
            }
            if (data && data.success === false) {
                if (String(data.error || '').includes('Sesión')) logout();
                // El Worker devuelve el detalle del fallo en `text` (p. ej. la
                // respuesta completa de una TestCard); antes se descartaba y quedaba
                // un genérico "Error en la API" que hacía inanalizables los tests.
                const detail = typeof data.text === 'string' ? data.text.trim() : '';
                const msg = data.error || (detail ? (detail.length > 2000 ? `${detail.slice(0, 2000)}…` : detail) : 'Error en la API');
                throw new Error(msg);
            }
            return data;
        } finally {
            if (timer !== undefined) clearTimeout(timer);
        }
    };
    const callApi = (body: Record<string, unknown>) => invoke('admin-api', body);
    const callWorker = (body: Record<string, unknown>) => invoke('admin-worker', body);

    /* ── Caché compartida de alertas activas ──
       Las alertas activas se necesitan en Panel, Usuarios, Códigos, Mapa y
       Tests: sin caché se descargaban hasta 4 veces seguidas. TTL de 60 s. */
    const alertsCache = useRef<{ key: string; t: number; data: { alerts: WeatherAlert[]; stats?: WStats } } | null>(null);
    const fetchActiveAlerts = async (force = false) => {
        const hit = alertsCache.current;
        if (!force && hit && hit.key === 'active-500' && Date.now() - hit.t < 60_000) return hit.data;
        const data = await callWorker({ action: 'get-weather-alerts', params: { active: 'true', limit: '500' } });
        alertsCache.current = { key: 'active-500', t: Date.now(), data };
        return data;
    };

    /* ── PANEL ── */
    const loadPanel = async (force = false) => {
        if (isFresh('panel') && !force) return;
        if (!beginLoad('panel')) return; // ya hay una carga en curso
        setPanelLoading(true);
        setPanelError(null);
        try {
            const from30 = new Date(Date.now() - 30 * 86400 * 1000).toISOString();
            const [a, l, u, c, l30] = await Promise.allSettled([
                fetchActiveAlerts(force),
                callWorker({ action: 'get-logs', params: { limit: '8' } }),
                callApi({ action: 'list' }),
                callWorker({ action: 'get-config' }),
                callWorker({ action: 'get-logs', params: { from: from30, limit: '500' } }),
            ]);
            if (a.status === 'fulfilled') { setAlerts(a.value.alerts || []); setWStats(a.value.stats || wStats); }
            if (l.status === 'fulfilled') { setLogs(l.value.logs || []); setLStats(l.value.stats || lStats); }
            if (u.status === 'fulfilled') { setUsers(u.value.users || []); setStats(u.value.stats || null); }
            if (c.status === 'fulfilled') { setCfg(c.value.config || {}); if (!dirtyRef.current) syncCfgDraft(c.value.config || {}); }
            if (l30.status === 'fulfilled') setLogs30(l30.value.logs || []);

            // Avisamos si alguna sección falló (antes se ignoraba en silencio)
            const failed = [a, l, u, c, l30].filter(r => r.status === 'rejected') as PromiseRejectedResult[];
            if (failed.length > 0) {
                const reason = failed[0].reason;
                setPanelError(`${failed.length} sección${failed.length > 1 ? 'es' : ''} no pudo${failed.length > 1 ? 'n' : ''} cargarse: ${reason instanceof Error ? reason.message : 'error de conexión'}`);
            }
            markLoaded('panel');
            markLoaded('usuarios');
            markLoaded('config');
            // Inventario proactivo de zonas sin CP: así el aviso de brechas
            // nuevas puede saltar aunque el admin no esté en Códigos postales
            // (se cachea con TTL como el resto; no bloquea el panel)
            void loadZoneGaps(force);
        } finally { setPanelLoading(false); endLoad('panel'); }
    };

    /* ── USUARIOS ── */
    const loadUsers = async (force = false) => {
        if (isFresh('usuarios') && !force) return;
        if (!beginLoad('usuarios')) return;
        setUsersLoading(true); setUsersError(null);
        try {
            const [list, al, lg] = await Promise.allSettled([
                callApi({ action: 'list' }),
                fetchActiveAlerts(force),
                callWorker({ action: 'get-logs', params: { limit: '300' } }),
            ]);
            if (list.status === 'fulfilled') {
                setUsers(list.value.users || []); setStats(list.value.stats || null);
            } else {
                throw list.reason;
            }
            if (al.status === 'fulfilled') setAlerts(al.value.alerts || []);
            if (lg.status === 'fulfilled') setLogs(lg.value.logs || []);
            markLoaded('usuarios');
        } catch (err) { setUsersError(err instanceof Error ? err.message : 'Error cargando usuarios'); }
        finally { setUsersLoading(false); endLoad('usuarios'); }
    };

    const handleDeleteUser = async (u: AdminUser) => {
        const ok = await askConfirm(
            'Eliminar usuario',
            `¿Eliminar definitivamente a ${u.email}? Esta acción no se puede deshacer.`,
            { confirmLabel: 'Eliminar' },
        );
        if (!ok) return;
        try {
            const res = await callApi({ action: 'delete', userId: u.id, targetEmail: u.email });
            setUsers(prev => prev.filter(x => x.id !== u.id));
            if (stats) setStats({ ...stats, total: stats.total - 1 });
            logAudit(`Usuario eliminado: ${u.email}`);
            if (selUser?.id === u.id) setSelUser(null);
            if (res && typeof res.warning === 'string' && res.warning) notify('err', res.warning);
            else notify('ok', `${u.email} eliminado`);
        } catch (err) { notify('err', err instanceof Error ? err.message : 'Error al eliminar'); }
    };

    /* ── ALERTAS ── */
    const loadWeather = async (force = false, form = wForm) => {
        if (isFresh('alertas') && !force) return;
        if (!beginLoad('alertas')) return;
        setAlertsLoading(true);
        setWeatherError(null);
        try {
            const params: Record<string, string> = { limit: form.limit || '100' };
            if (form.severity) params.severity = form.severity;
            if (form.area) params.area = form.area;
            if (form.active) params.active = form.active;
            const data = await callWorker({ action: 'get-weather-alerts', params });
            setAlerts(data.alerts || []);
            setWStats(data.stats || { extreme: 0, severe: 0, moderate: 0, minor: 0, total: 0 });
            markLoaded('alertas');
        } catch (err) {
            const msg = err instanceof Error ? err.message : 'Error cargando alertas';
            setWeatherError(msg); notify('err', msg);
        }
        finally { setAlertsLoading(false); endLoad('alertas'); }
    };

    /* ── LOGS ── */
    const loadLogs = async (force = false, form = lForm) => {
        if (isFresh('logs') && !force) return;
        if (!beginLoad('logs')) return;
        setLogsLoading(true);
        setLogsError(null);
        try {
            const params: Record<string, string> = { limit: form.limit || '100' };
            if (form.type) params.type = form.type;
            if (form.from) params.from = `${form.from}T00:00:00Z`;
            if (form.to) params.to = `${form.to}T23:59:59Z`;
            const data = await callWorker({ action: 'get-logs', params });
            setLogs(data.logs || []);
            setLStats(data.stats || { email: 0, telegram: 0, push: 0, total: 0 });
            markLoaded('logs');
        } catch (err) {
            const msg = err instanceof Error ? err.message : 'Error cargando notificaciones';
            setLogsError(msg); notify('err', msg);
        }
        finally { setLogsLoading(false); endLoad('logs'); }
    };

    /* ── CÓDIGOS POSTALES ── */
    const loadPostalCodes = async (force = false) => {
        if (isFresh('postal') && !force) return;
        if (!beginLoad('postal')) return; // ya se está descargando (evita 2×38 páginas)
        try {
            setPostalProgress({ done: 0, loading: true });
            setPostalFailed(0);
            // Las alertas activas son necesarias para calcular la cobertura CP↔zona
            void fetchActiveAlerts(force)
                .then(data => setAlerts(data.alerts || []))
                .catch(() => { /* la cobertura se recalculará cuando haya datos */ });
            const all: PostalMapping[] = [];
            let next = 0; let done = 0; let failed = 0;
            const run = async () => {
                while (next < TOTAL_POSTAL_PAGES) {
                    const page = next++;
                    try {
                        const data = await callWorker({ action: 'get-postal-codes', params: { page: String(page) } });
                        all.push(...(data.mappings || []));
                    } catch { failed++; }
                    done++;
                    setPostalProgress({ done, loading: done < TOTAL_POSTAL_PAGES });
                }
            };
            await Promise.all(Array.from({ length: 6 }, run));
            all.sort((a, b) => (a.postal_code || '').localeCompare(b.postal_code || ''));
            setPostal(all);
            markLoaded('postal');
            setPostalProgress({ done: TOTAL_POSTAL_PAGES, loading: false });
            // Antes las páginas fallidas se ignoraban en silencio → base incompleta
            if (failed > 0) {
                setPostalFailed(failed);
                notify('err', `${failed} de ${TOTAL_POSTAL_PAGES} páginas fallaron: la base puede estar incompleta`);
            }
        } finally { endLoad('postal'); }
    };

    /* ── INVENTARIO DE ZONAS AEMET SIN CP (brechas proactivas) ──
       Compara el catálogo de zonas de AEMET (alertas activas + archivadas,
       hasta 500 de cada tipo) con la base de CP: las zonas sin ningún CP
       son un problema proactivo, exista o no alerta vigente. */
    const loadZoneGaps = async (force = false) => {
        if (isFresh('zonagaps') && !force) return;
        if (!beginLoad('zonagaps')) return;
        setGapsLoading(true);
        setGapsError(null);
        try {
            const [act, arc] = await Promise.allSettled([
                callWorker({ action: 'get-weather-alerts', params: { active: 'true', limit: '500' } }),
                callWorker({ action: 'get-weather-alerts', params: { active: 'false', limit: '500' } }),
            ]);
            if (act.status === 'rejected') throw act.reason;
            setGapActive(act.value.alerts || []);
            if (arc.status === 'fulfilled') setGapArchived(arc.value.alerts || []);
            // Sin histórico el inventario sigue siendo útil (activas), pero se avisa
            else notify('err', 'No se pudo cargar el histórico de alertas: el inventario de zonas puede estar incompleto');
            markLoaded('zonagaps');
        } catch (err) {
            const msg = err instanceof Error ? err.message : 'Error cargando el inventario de zonas sin CP';
            setGapsError(msg); notify('err', msg);
        } finally { setGapsLoading(false); endLoad('zonagaps'); }
    };

    /** Salta a la pestaña Alertas filtrando por zona (mismo patrón que el buscador global: un solo lanzamiento). */
    const openAlertsForZone = (zone: string) => {
        const form = { ...wForm, area: zone, active: 'true' };
        setWForm(f => ({ ...f, area: zone, active: 'true' }));
        setTab('alertas');
        setOpenAlert(null);
        void loadWeather(true, form);
    };

    const savePostal = async () => {
        if (!postalModal) return;
        const cp = postalModal.cp.trim();
        const zone = postalModal.zone.trim();
        const prov = postalModal.prov.trim();
        if (!cp || !zone || !prov) { notify('err', 'Rellena código postal, zona y provincia'); return; }
        setPostalSaving(true);
        try {
            await callWorker({
                action: 'save-postal-code',
                params: { postal_code: cp, aemet_zone_name: zone, province: prov, old_postal_code: postalModal.cp },
            });
            setPostal(prev => {
                const withoutOld = postalModal.isNew ? prev : prev.filter(p => p.postal_code !== postalModal.cp);
                const next = [...withoutOld.filter(p => p.postal_code !== cp), { postal_code: cp, aemet_zone_name: zone, province: prov }];
                next.sort((a, b) => a.postal_code.localeCompare(b.postal_code));
                return next;
            });
            setPostalModal(null);
            logAudit(`CP ${cp} ${postalModal.isNew ? 'creado' : 'actualizado'} → ${zone} (${prov})`);
            notify('ok', `Código ${cp} guardado`);
        } catch (err) { notify('err', err instanceof Error ? err.message : 'Error al guardar'); }
        finally { setPostalSaving(false); }
    };

    const deletePostal = async (cp: string) => {
        const ok = await askConfirm('Eliminar código postal', `¿Eliminar el código postal ${cp}? Los usuarios de ese CP dejarían de recibir alertas de su zona.`, { confirmLabel: 'Eliminar' });
        if (!ok) return;
        try {
            await callWorker({ action: 'delete-postal-code', params: { postal_code: cp } });
            setPostal(prev => prev.filter(p => p.postal_code !== cp));
            logAudit(`CP ${cp} eliminado`);
            notify('ok', `Código ${cp} eliminado`);
        } catch (err) { notify('err', err instanceof Error ? err.message : 'Error al eliminar'); }
    };

    /* ── MAPA ── */
    const loadMapData = async (force = false) => {
        if (isFresh('mapa') && !force) return;
        if (!beginLoad('mapa')) return;
        setMapLoading(true);
        setMapError(null);
        try {
            const data = await fetchActiveAlerts(force);
            setMapAlerts(data.alerts || []);
            markLoaded('mapa');
            // La base de CP es estática: solo se pide si falta (presencia, sin
            // TTL) → el auto-refresco del mapa no vuelve a bajar las 38 páginas
            if (!loaded.current.has('postal')) await loadPostalCodes();
        } catch (err) {
            const msg = err instanceof Error ? err.message : 'Error cargando el mapa';
            setMapError(msg); notify('err', msg);
        }
        finally { setMapLoading(false); endLoad('mapa'); }
    };

    const mapPoints = useMemo<MapPoint[]>(() => {
        if (mapAlerts.length === 0 || postal.length === 0) return [];
        const points: MapPoint[] = [];
        for (const p of postal) {
            const zone = (p.aemet_zone_name || '').trim();
            if (!zone || !p.postal_code) continue;
            const zoneKey = normalizeZone(zone);
            // AEMET lista las áreas afectadas separadas por ';' → comparamos cada una
            // normalizando acentos y mayúsculas (p. ej. "Costa - Ampurdán" ≈ "costa ampurdan")
            const matched = mapAlerts.filter(a => alertZoneKeys(a.area_desc).includes(zoneKey));
            if (matched.length > 0) {
                points.push({ postalCode: p.postal_code, zone, province: p.province || '', alerts: matched });
            }
        }
        return points;
    }, [postal, mapAlerts]);

    const uniqueZones = useMemo(() => Array.from(new Set(postal.map(p => p.aemet_zone_name).filter(Boolean))).sort(), [postal]);
    const uniqueProvinces = useMemo(() => Array.from(new Set(postal.map(p => p.province).filter(Boolean))).sort(), [postal]);

    const postalFiltered = useMemo(() => {
        const q = postalSearch.trim().toLowerCase();
        if (!q) return postal;
        return postal.filter(p =>
            (p.postal_code || '').includes(q) ||
            (p.aemet_zone_name || '').toLowerCase().includes(q) ||
            (p.province || '').toLowerCase().includes(q));
    }, [postal, postalSearch]);

    /* ── CONFIG ── */
    const loadConfig = async (force = false) => {
        if (isFresh('config') && !force) return;
        if (!beginLoad('config')) return;
        setCfgLoading(true);
        setCfgError(null);
        try {
            const data = await callWorker({ action: 'get-config' });
            setCfg(data.config || {});
            auditRef.current = parseAudit(data.config?.admin_audit_log);
            // No pisamos el borrador si hay cambios sin guardar (p. ej. por auto-refresco)
            if (!dirtyRef.current) syncCfgDraft(data.config || {});
            markLoaded('config');
        } catch (err) {
            const msg = err instanceof Error ? err.message : 'Error cargando configuración';
            setCfgError(msg); notify('err', msg);
        }
        finally { setCfgLoading(false); endLoad('config'); }
    };

    /** Guarda una clave; devuelve true/false y avisa del error en pantalla. */
    const saveRawConfig = async (key: string, value: string) => {
        try {
            await callWorker({ action: 'save-config', key, value });
            setCfg(prev => ({ ...prev, [key]: value }));
            return true;
        } catch (err) {
            notify('err', `No se pudo guardar "${key}": ${err instanceof Error ? err.message : 'error de conexión'}`);
            return false;
        }
    };

    // Registro de auditoría: se encadena en serie para que dos acciones seguidas
    // no se pisen (antes cada entrada leía `cfg` en crudo y la segunda pisaba a
    // la primera porque ninguna esperaba a guardar la anterior)
    const auditRef = useRef<AuditEntry[] | null>(null);
    const auditChain = useRef<Promise<void>>(Promise.resolve());
    const logAudit = (what: string) => {
        const entry: AuditEntry = { t: new Date().toISOString(), who: sessionStorage.getItem(ADMIN_USER_KEY) || 'admin', what };
        auditChain.current = auditChain.current.then(async () => {
            const base = auditRef.current ?? parseAudit(cfg.admin_audit_log);
            const next = [entry, ...base].slice(0, 100);
            auditRef.current = next;
            await saveRawConfig('admin_audit_log', JSON.stringify(next));
        });
    };

    /**
     * Guarda un bloque de configuración con feedback (spinner + toast),
     * y si algo falla hace rollback de las claves ya escritas para no
     * dejar la configuración guardada a medias.
     */
    const saveConfigValues = async (
        entries: [string, string][],
        okMsg = '¡Guardado!',
        block?: string,
        dirtyKeys: string[] = [],
    ) => {
        if (block) setSavingBlock(block);
        const prev: Record<string, string> = {};
        const written: string[] = [];
        try {
            for (const [k, v] of entries) {
                prev[k] = cfg[k] ?? '';
                await callWorker({ action: 'save-config', key: k, value: v });
                written.push(k);
                setCfg(p => ({ ...p, [k]: v }));
            }
            clearDirty(dirtyKeys);
            logAudit(`Configuración actualizada: ${entries.map(e => e[0]).join(', ')}`);
            notify('ok', okMsg);
            return true;
        } catch (err) {
            // Rollback best-effort de lo que ya se había escrito
            for (const k of written) {
                try {
                    await callWorker({ action: 'save-config', key: k, value: prev[k] });
                    setCfg(p => ({ ...p, [k]: prev[k] }));
                } catch { /* sin red no hay rollback: se avisa abajo */ }
            }
            const saved = written.length > 0 ? ` Se revirtieron ${written.length} cambio${written.length > 1 ? 's' : ''}.` : '';
            notify('err', `${err instanceof Error ? err.message : 'Error al guardar'}.${saved}`);
            return false;
        } finally {
            if (block) setSavingBlock(null);
        }
    };

    /* ── TESTS ── */
    const loadWorkerData = async (force = false) => {
        if (isFresh('tests') && !force) return;
        if (!beginLoad('tests')) return;
        setWorkerLoading(true);
        setWorkerError(null);
        try {
            const [alertsRes, usersRes, predRes] = await Promise.allSettled([
                fetchActiveAlerts(force),
                callWorker({ action: 'get-users' }),
                callWorker({ action: 'run-test', path: '/test-national-prediction' }),
            ]);

            let fAlerts: WeatherAlert[] = [];
            if (alertsRes.status === 'fulfilled' && Array.isArray(alertsRes.value.alerts) && alertsRes.value.alerts.length > 0) {
                fAlerts = alertsRes.value.alerts;
            } else if (alerts.length > 0) {
                fAlerts = alerts;
            } else {
                try {
                    const recent = await callWorker({ action: 'get-weather-alerts', params: { limit: '50' } });
                    if (recent.alerts?.length) fAlerts = recent.alerts;
                } catch { /* ignore */ }
            }
            setWorkerAlerts(fAlerts);

            let fUsers: WorkerUser[] = [];
            if (usersRes.status === 'fulfilled' && Array.isArray(usersRes.value.users) && usersRes.value.users.length > 0) {
                fUsers = usersRes.value.users;
            } else if (users.length > 0) {
                fUsers = users.map(u => ({ id: u.id, email: u.email }));
            }
            setWorkerUsers(fUsers);

            // Preseleccionar valores por defecto para que los selects nunca queden vacíos
            if (fAlerts.length > 0) {
                const firstAlertId = fAlerts[0].aemet_id || fAlerts[0].id;
                testSel.ensure('info-id', firstAlertId);
                testSel.ensure('email-id', firstAlertId);
                testSel.ensure('push-id', firstAlertId);
            }
            if (fUsers.length > 0) {
                const firstUserWithEmail = fUsers.find(u => u.email)?.email || '';
                const firstUserId = fUsers[0].id;
                if (firstUserWithEmail) {
                    testSel.ensure('email-to', firstUserWithEmail);
                    testSel.ensure('map-to', firstUserWithEmail);
                }
                if (firstUserId) {
                    testSel.ensure('push-user', firstUserId);
                }
            }

            setNationalPrediction(predRes.status === 'fulfilled'
                ? (predRes.value.data?.text || predRes.value.text || 'Sin datos')
                : 'Error cargando la predicción nacional');

            // Si fallaron las tres fuentes y no hay datos previos, avisamos en
            // pantalla (antes los selects quedaban con "No hay datos disponibles"
            // sin explicar por qué)
            const allFailed = alertsRes.status === 'rejected' && usersRes.status === 'rejected' && predRes.status === 'rejected';
            if (allFailed && fAlerts.length === 0 && fUsers.length === 0) {
                setWorkerError('No se pudieron cargar los datos de tests (alertas, usuarios y predicción nacional). Comprueba la conexión y reintenta.');
            } else {
                markLoaded('tests');
            }
        } catch (err) {
            setWorkerError(err instanceof Error ? err.message : 'Error cargando los datos de tests');
        } finally { setWorkerLoading(false); endLoad('tests'); }
    };

    const runTest = async (id: string, path: string, params?: Record<string, string>, showImage = false) => {
        setTestResult(prev => ({ ...prev, [id]: { loading: true, msg: 'Ejecutando...' } }));
        try {
            const data = await callWorker({ action: 'run-test', path, params });
            const innerData = data.data;
            const isInnerError = innerData && typeof innerData === 'object' && (
                innerData.success === false ||
                innerData.ok === false ||
                Boolean(innerData.error)
            );
            const isSuccess = Boolean(data.success && !isInnerError && (!data.status || data.status < 400));

            const imgUrl = showImage && (
                (typeof innerData?.url === 'string' && innerData.url) ||
                (typeof innerData?.imageUrl === 'string' && innerData.imageUrl) ||
                (typeof innerData?.image_url === 'string' && innerData.image_url) ||
                (typeof innerData?.mapUrl === 'string' && innerData.mapUrl) ||
                (typeof data.text === 'string' && (data.text.startsWith('http') || data.text.startsWith('data:image/')) && data.text.trim())
            );

            if (imgUrl) {
                setTestResult(prev => ({ ...prev, [id]: { loading: false, ok: true, msg: imgUrl } }));
            } else {
                const pretty = innerData ? JSON.stringify(innerData, null, 2) : (data.text || (isSuccess ? 'OK' : 'Error en la respuesta'));
                setTestResult(prev => ({ ...prev, [id]: { loading: false, ok: isSuccess, msg: pretty } }));
            }
        } catch (err) {
            setTestResult(prev => ({ ...prev, [id]: { loading: false, ok: false, msg: err instanceof Error ? err.message : 'Error' } }));
        }
    };

    const runTwitterIntent = async () => {
        setTestResult(prev => ({ ...prev, twitter: { loading: true, msg: 'Preparando...' } }));
        // Se abre la ventana de forma síncrona (mismo gesto del clic): si se hace
        // tras el await, los navegadores la bloquean como popup no solicitado
        const popup = window.open('about:blank', '_blank');
        try {
            const data = await callWorker({ action: 'run-test', path: '/test-twitter' });
            const text = data.data?.text;
            if (text) {
                if (popup) {
                    popup.location.href = 'https://twitter.com/intent/tweet?text=' + encodeURIComponent(text);
                    setTestResult(prev => ({ ...prev, twitter: { loading: false, ok: true, msg: `Ventana de publicación abierta con texto:\n\n"${text}"` } }));
                } else {
                    // Popup bloqueado: se muestra el texto para copiarlo a mano
                    setTestResult(prev => ({ ...prev, twitter: { loading: false, ok: false, msg: `El navegador bloqueó la ventana. Texto para publicar:\n\n"${text}"` } }));
                }
            } else {
                popup?.close();
                setTestResult(prev => ({ ...prev, twitter: { loading: false, ok: false, msg: data.text || 'Error al generar el texto' } }));
            }
        } catch (err) {
            popup?.close();
            setTestResult(prev => ({ ...prev, twitter: { loading: false, ok: false, msg: err instanceof Error ? err.message : 'Error' } }));
        }
    };

    const runSupabaseConnTest = async () => {
        setTestResult(prev => ({ ...prev, 'supabase-conn': { loading: true, msg: 'Probando conexión con Supabase...' } }));
        try {
            const start = performance.now();
            const data = await callApi({ action: 'list' });
            const elapsed = Math.round(performance.now() - start);
            const userCount = Array.isArray(data.users) ? data.users.length : 0;
            const verified = data.stats?.verified ?? 0;
            setTestResult(prev => ({
                ...prev,
                'supabase-conn': {
                    loading: false,
                    ok: true,
                    msg: `Conexión con Supabase OK (${elapsed} ms)\n\n• Base de datos (Postgres): Accesible\n• Auth Admin API: Accesible\n• Total usuarios: ${userCount}\n• Verificados: ${verified}`,
                },
            }));
        } catch (err) {
            setTestResult(prev => ({
                ...prev,
                'supabase-conn': {
                    loading: false,
                    ok: false,
                    msg: `Fallo de conexión con Supabase: ${err instanceof Error ? err.message : 'Error desconocido'}`,
                },
            }));
        }
    };

    const runAemetConnTest = async () => {
        setTestResult(prev => ({ ...prev, 'aemet-conn': { loading: true, msg: 'Consultando API OpenData de AEMET...' } }));
        try {
            const apiKey = import.meta.env.VITE_AEMET_API_KEY || '';
            if (!apiKey) {
                setTestResult(prev => ({
                    ...prev,
                    'aemet-conn': {
                        loading: false,
                        ok: false,
                        msg: 'VITE_AEMET_API_KEY no está configurada en las variables de entorno.',
                    },
                }));
                return;
            }
            const res = await fetch(`https://opendata.aemet.es/opendata/api/prediccion/nacional/hoy?api_key=${encodeURIComponent(apiKey)}`, {
                headers: { Accept: 'application/json' },
            });
            const data = await res.json();
            if (res.status === 200 && data.estado === 200) {
                setTestResult(prev => ({
                    ...prev,
                    'aemet-conn': {
                        loading: false,
                        ok: true,
                        msg: `Conexión con AEMET OK (HTTP 200)\n\n• Clave API: Válida\n• URL de datos: ${data.datos ? 'Generada' : 'N/A'}\n• Descripción: ${data.descripcion || 'OK'}`,
                    },
                }));
            } else if (res.status === 401 || data.estado === 401) {
                setTestResult(prev => ({
                    ...prev,
                    'aemet-conn': {
                        loading: false,
                        ok: false,
                        msg: `AEMET API Key expirada o no autorizada (HTTP ${res.status}):\n\n"${data.descripcion || 'Credencial no autorizada'}"\n\nAcción requerida: Renovar la credencial en opendata.aemet.es y actualizar VITE_AEMET_API_KEY en Vercel.`,
                    },
                }));
            } else {
                setTestResult(prev => ({
                    ...prev,
                    'aemet-conn': {
                        loading: false,
                        ok: false,
                        msg: `Respuesta de AEMET: Estado ${data.estado || res.status} — ${data.descripcion || 'Error en la petición'}`,
                    },
                }));
            }
        } catch (err) {
            setTestResult(prev => ({
                ...prev,
                'aemet-conn': {
                    loading: false,
                    ok: false,
                    msg: `Error al conectar con AEMET: ${err instanceof Error ? err.message : 'Error de red'}`,
                },
            }));
        }
    };

    const logout = (reason?: string) => {
        // Revoca el token en el servidor (fire-and-forget): admin-api y
        // admin-worker dejan de aceptarlo al instante; si la llamada falla,
        // el token caduca solo a las 12 h
        if (token) {
            void supabase.functions.invoke('admin-auth', { body: { action: 'logout', token } }).catch(() => { /* sin red: no bloquea el logout */ });
        }
        sessionStorage.removeItem(TOKEN_KEY);
        sessionStorage.removeItem(ADMIN_USER_KEY);
        sessionStorage.removeItem(ADMIN_TS_KEY);
        sessionStorage.removeItem(ADMIN_WARNED_KEY);
        sessionStorage.removeItem(CI_CACHE_KEY);
        setToken(null);
        // Limpia todo el estado de la sesión anterior (evita parpadeos al reentrar)
        loaded.current.clear();
        alertsCache.current = null;
        setUsers([]); setStats(null); setUsersError(null);
        setAlerts([]); setWStats({ extreme: 0, severe: 0, moderate: 0, minor: 0, total: 0 });
        setLogs([]); setLStats({ email: 0, telegram: 0, push: 0, total: 0 }); setLogs30([]);
        setMapAlerts([]); setPostal([]); setPostalFailed(0); setPostalSearch('');
        setCfg({}); setCfgDraft({ tgHours: '', tgLevels: ['red', 'orange'], twHours: '', aemetInterval: '15', aemetRetry: '2', dailyTime: '', supportEmail: '' });
        setDirtyFields(new Set()); setSavingBlock(null); setPanelError(null);
        setTestResult({}); setWorkerAlerts([]); setWorkerUsers([]); setNationalPrediction('Cargando...');
        setSelUser(null); setGSearch(''); setGOpen(false); setPreviewAlert(null); setPostalModal(null);
        // Filtros, búsquedas y selects de la pestaña anterior
        setWForm({ severity: '', area: '', active: 'true', limit: '100' });
        setLForm({ type: '', from: '', to: '', limit: '100' });
        setPostalProgress({ done: 0, loading: false });
        setSearch(''); setAlertQuery(''); setAlertLimit(20);
        setUserFilter('all'); setUserProv(''); setOpenAlert(null);
        // Errores de carga y estado de tests de la sesión anterior
        setWeatherError(null); setLogsError(null); setCfgError(null); setMapError(null);
        setWorkerError(null); setWorkerLoading(false);
        // Inventario de zonas sin CP de la sesión anterior
        setGapActive([]); setGapArchived([]); setGapsError(null); setGapSearch('');
        auditRef.current = null; auditChain.current = Promise.resolve();
        testSel.reset();
        setLastRefresh(null);
        setUsername(''); setPassword('');
        setTab('panel');
        if (reason) setLoginError(reason);
    };

    const goto = (t: Tab, force = false) => {
        setTab(t);
        if (!token) return;
        if (t === 'panel') loadPanel(force);
        else if (t === 'usuarios') loadUsers(force);
        else if (t === 'alertas') loadWeather(force);
        else if (t === 'notificaciones') loadLogs(force);
        else if (t === 'codigos') { loadPostalCodes(force); loadZoneGaps(force); }
        else if (t === 'mapa') loadMapData(force);
        else if (t === 'config') loadConfig(force);
        else if (t === 'tests') loadWorkerData(force);
    };

    const refreshCurrent = () => { goto(tab, true); notify('ok', 'Actualizando...'); };

    /* ── BUSCADOR GLOBAL (Fase 5) ── */
    const renderGlobalSearch = (mobile: boolean) => (
        <div className={`relative ${mobile
            ? 'md:hidden px-4 pt-3 pb-3 bg-gradient-to-r from-brand to-brand-500'
            : 'hidden md:block flex-1 max-w-[400px] mx-4'}`}>
            <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-white/70 z-10" style={{ fontSize: 17 }}>search</span>
                <input
                    type="search"
                    value={gSearch}
                    onChange={e => { setGSearch(e.target.value); setGOpen(true); }}
                    onFocus={() => setGOpen(true)}
                    onClick={() => setGOpen(true)}
                    placeholder="Buscar usuario, CP o alerta…"
                    aria-label="Buscar en el panel"
                    autoFocus={mobile}
                    className="w-full h-9 pl-9 pr-3 rounded-xl bg-white/15 border border-white/20 text-white text-sm placeholder-white/60 outline-none focus:bg-surface focus:text-ink focus:placeholder-ink-500 focus:border-white transition-all" />
            </div>
            {gOpen && gResults !== null && (
                <div className="absolute left-0 right-0 top-full mt-1.5 bg-surface rounded-2xl shadow-2xl border border-line/40 overflow-hidden max-h-[70vh] overflow-y-auto">
                    {gResults.length === 0 ? (
                        <div className="px-4 py-5 text-center">
                            <p className="text-xs font-bold text-ink-700">Sin resultados para «{gSearch.trim()}»</p>
                            <p className="text-[11px] text-ink-500 mt-1">Prueba con un email, un código postal (28001) o el nombre de una zona</p>
                        </div>
                    ) : gResults.map(group => (
                        <div key={group.group}>
                            <p className="px-4 pt-2.5 pb-1 text-xs font-extrabold uppercase tracking-wider text-ink-500 bg-canvas">{group.group}</p>
                            {group.items.map(it => (
                                <button key={it.id} onMouseDown={e => { e.preventDefault(); it.go(); }}
                                    className="w-full text-left px-4 py-2.5 flex items-center gap-3 hover:bg-canvas transition-colors border-t border-line/20">
                                    <span className="w-7 h-7 rounded-lg bg-brand/15 flex items-center justify-center flex-shrink-0">
                                        <span className="material-symbols-outlined text-brand-ink" style={{ fontSize: 15 }}>{it.icon}</span>
                                    </span>
                                    <div className="min-w-0 flex-1">
                                        <p className="text-xs font-bold text-ink truncate">{it.label}</p>
                                        {it.sub && <p className="text-[11px] text-ink-500 truncate">{it.sub}</p>}
                                    </div>
                                    <span className="material-symbols-outlined text-ink-500" style={{ fontSize: 16 }}>arrow_forward</span>
                                </button>
                            ))}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );

    const handleLogin = async (e: FormEvent) => {
        e.preventDefault();
        setLoginLoading(true); setLoginError(null);
        try {
            const { data, error, response } = await supabase.functions.invoke('admin-auth', { body: { username, password } });
            if (error) {
                // Extrae el motivo real del body JSON (p.ej. "Credenciales incorrectas")
                // en vez del genérico "Edge Function returned a non-2xx status code".
                const real = await extractFnError(response, error);
                throw new Error(real.message);
            }
            if (!data?.success) throw new Error(data?.error || 'Error de autenticación');
            sessionStorage.setItem(TOKEN_KEY, data.token);
            sessionStorage.setItem(ADMIN_USER_KEY, username);
            sessionStorage.setItem(ADMIN_TS_KEY, String(Date.now()));
            sessionStorage.removeItem(ADMIN_WARNED_KEY);
            setToken(data.token);
        } catch (err) { setLoginError(err instanceof Error ? err.message : 'Error de autenticación'); }
        finally { setLoginLoading(false); }
    };

    /* ── FILTROS Y CÓMPUTOS ── */
    const filteredUsers = useMemo(() => {
        const q = search.trim().toLowerCase();
        return users.filter(u => {
            if (q && !((u.email || '').toLowerCase().includes(q) || (u.name || '').toLowerCase().includes(q) || (u.postalCode || '').includes(q))) return false;
            if (userFilter === 'verified' && !u.isVerified) return false;
            if (userFilter === 'unverified' && u.isVerified) return false;
            if (userFilter === 'withcp' && !u.postalCode) return false;
            if (userFilter === 'nocp' && u.postalCode) return false;
            if (userProv && !(u.postalCode || '').startsWith(userProv)) return false;
            return true;
        });
    }, [users, search, userFilter, userProv]);

    const provinceOptions = useMemo(() => {
        const m = new Map<string, string>();
        for (const p of postal) {
            const pref = (p.postal_code || '').slice(0, 2);
            if (pref.length === 2 && p.province && !m.has(pref)) m.set(pref, p.province);
        }
        return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
    }, [postal]);

    /* ── SALUD DE SERVICIOS (Fase 1) ── */
    const services = useMemo<ServiceHealth[]>(() => {
        const now = new Date();
        const nowMs = now.getTime();
        const age = (d: Date | null) => (d ? nowMs - d.getTime() : Infinity);
        const madridHM = new Intl.DateTimeFormat('es-ES', {
            timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hour12: false,
        }).format(now);
        const madridDate = new Intl.DateTimeFormat('sv-SE', {
            timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit',
        }).format(now);
        const toMin = (hm: string) => {
            const m = hm.match(/^(\d{1,2}):(\d{2})/);
            return m ? Number(m[1]) * 60 + Number(m[2]) : 480;
        };

        const items: ServiceHealth[] = [];

        // AEMET: cada N minutos → caído a los 3× intervalo (mín. 45 min)
        const intervalMin = Number(cfg.aemet_check_interval_minutes) || 15;
        const aemetLast = parseV(cfg.last_alerts_check_time);
        const aemetMaxMs = Math.max(intervalMin * 3, 45) * 60 * 1000;
        const aemetAge = age(aemetLast);
        items.push({
            id: 'aemet', label: 'Alertas AEMET',
            desc: 'Descarga periódicamente las alertas oficiales de la API de AEMET, las guarda en base de datos y avisa a los usuarios de las zonas afectadas.',
            icon: 'cloud_sync', color: SERVICE_HEX.aemet,
            last: aemetLast,
            state: !aemetLast ? 'unknown' : aemetAge > aemetMaxMs ? 'down' : aemetAge > aemetMaxMs * 0.7 ? 'warn' : 'ok',
            hint: `cada ${intervalMin} min`,
            // El cron equivale al automático: descarga y procesa alertas reales,
            // lo que puede disparar notificaciones a los usuarios → confirmación
            test: { id: 'svc-cron', path: '/test-cron', confirm: 'Ejecutar el cron descarga y procesa alertas reales: puede enviar notificaciones a los usuarios. ¿Continuar?' },
        });

        // Resumen Telegram: máx. 26 h entre envíos
        const tgLast = parseV(cfg.last_telegram_report_time);
        const tgAge = age(tgLast);
        items.push({
            id: 'telegram', label: 'Resumen Telegram',
            desc: 'Envía al canal de Telegram un resumen con las alertas activas a las horas configuradas, filtrando por los niveles de severidad elegidos.',
            icon: 'send', color: SERVICE_HEX.telegram,
            last: tgLast,
            state: !tgLast ? 'unknown' : tgAge > 26 * 3600e3 ? 'down' : tgAge > 20 * 3600e3 ? 'warn' : 'ok',
            hint: `horas: ${parseHours(cfg.telegram_summary_hours, [9, 17]).map(h => `${h}h`).join(' · ')}`,
            test: { id: 'svc-tgsum', path: '/test-telegram-summary', confirm: 'Esto enviará el resumen de alertas al canal real de Telegram. ¿Continuar?' },
        });

        // Previsión diaria: enviada hoy y aún no pasó la hora+2h
        const sched = cfg.daily_forecast_time || '08:00';
        const sentToday = dayKey(cfg.last_daily_sent_date || '') === madridDate || dayKey(cfg.last_daily_sent_id || '') === madridDate;
        const pastSched = toMin(madridHM) > toMin(sched) + 120;
        items.push({
            id: 'daily', label: 'Previsión diaria',
            desc: 'Cada día envía la previsión meteorológica por email y Telegram a la hora programada a todos los usuarios suscritos.',
            icon: 'wb_twilight', color: SERVICE_HEX.daily,
            last: parseV(cfg.last_daily_sent_date) || parseV(cfg.last_daily_sent_id),
            state: sentToday ? 'ok' : pastSched ? 'down' : 'ok',
            hint: sentToday ? `enviada hoy a las ${sched}` : `programada a las ${sched}`,
            test: { id: 'svc-daily', path: '/test-daily-forecast-telegram', confirm: 'Esto enviará la previsión diaria a los suscritos por Telegram. ¿Continuar?' },
        });

        // Twitter/X: puede que el Worker no registre última publicación
        const twLast = parseV(cfg.last_tweet_time || cfg.last_twitter_post_time || cfg.last_auto_tweet_time || cfg.twitter_last_time);
        const twAge = age(twLast);
        items.push({
            id: 'twitter', label: 'Twitter / X',
            desc: 'Publica automáticamente la predicción nacional en X (Twitter) a las horas configuradas, sin intervención manual.',
            icon: 'alternate_email', color: SERVICE_HEX.twitter,
            last: twLast,
            state: !twLast ? 'unknown' : twAge > 26 * 3600e3 ? 'down' : twAge > 22 * 3600e3 ? 'warn' : 'ok',
            hint: `horas: ${parseHours(cfg.twitter_forecast_hours, [8, 20]).map(h => `${h}h`).join(' · ')}`,
            test: { id: 'svc-twitter', path: '/test-twitter' },
        });

        return items;
    }, [cfg]);

    const downServices = (panelLoading || Object.keys(cfg).length === 0) ? [] : services.filter(s => s.state === 'down');

    /* ── COBERTURA CP↔ZONA (Fase 2) ── */
    const coverage = useMemo<CoverageInfo>(() => {
        // Comparamos zonas normalizadas (sin acentos ni puntuación) para no marcar
        // falsos "sin CP" por diferencias de mayúsculas/acentos de AEMET
        const zoneSet = new Set(postal.map(p => normalizeZone(p.aemet_zone_name)).filter(Boolean));
        const unmapped: { alert: WeatherAlert; missing: string[] }[] = [];
        for (const a of alerts) {
            const parts = (a.area_desc || '')
                .split(';').map(s => s.trim()).filter(Boolean)
                .filter(p => normalizeZone(p) !== 'espana');
            if (parts.length === 0) continue;
            const missing = parts.filter(p => !zoneSet.has(normalizeZone(p)));
            if (missing.length > 0) unmapped.push({ alert: a, missing });
        }
        const total = alerts.filter(a => (a.area_desc || '').split(';').map(s => s.trim()).filter(p => p && normalizeZone(p) !== 'espana').length > 0).length;
        const pct = total === 0 ? 100 : Math.round(((total - unmapped.length) / total) * 100);
        const invalid = postal.filter(p => {
            const cp = p.postal_code || '';
            if (!/^\d{5}$/.test(cp)) return true;
            const pref = Number(cp.slice(0, 2));
            return pref < 1 || pref > 52;
        });
        const counts = new Map<string, number>();
        for (const p of postal) counts.set(p.postal_code, (counts.get(p.postal_code) || 0) + 1);
        const duplicates = [...counts.entries()].filter(([, n]) => n > 1).map(([cp]) => cp).sort();
        return { pct, total, unmapped, invalid, duplicates };
    }, [alerts, postal]);

    /* ── BRECHAS PROACTIVAS: zonas AEMET sin ningún CP ── */
    const zoneGaps = useMemo(() => gapZones(postal, gapActive, gapArchived), [postal, gapActive, gapArchived]);
    const zoneGapsFiltered = useMemo(() => {
        const q = normalizeZone(gapSearch);
        return q ? zoneGaps.filter(g => g.key.includes(q)) : zoneGaps;
    }, [zoneGaps, gapSearch]);
    // Complemento: zonas de la base que AEMET no menciona en el catálogo
    // analizado (informativo: pueden ser válidas sin alertas recientes)
    const orphanZoneList = useMemo(
        () => orphanZones(postal, [...gapActive, ...gapArchived]),
        [postal, gapActive, gapArchived],
    );

    // Aviso de zonas nuevas sin CP: se comparan con el snapshot de la última
    // revisión (localStorage) y solo se avisa de las que han aparecido desde
    // entonces; la primera vez se siembra el snapshot sin avisar.
    useEffect(() => {
        if (gapsLoading || postal.length === 0) return;
        let prev: string[] | null = null;
        try {
            const raw = localStorage.getItem(GAPS_SNAPSHOT_KEY);
            const parsed: unknown = raw ? JSON.parse(raw) : null;
            prev = Array.isArray(parsed) ? parsed.filter((k): k is string => typeof k === 'string') : null;
        } catch { prev = null; }
        const current = zoneGaps.map(g => g.key);
        try { localStorage.setItem(GAPS_SNAPSHOT_KEY, JSON.stringify(current)); } catch { /* sin storage: sin aviso */ }
        const fresh = newGapKeys(prev, current);
        if (fresh.length > 0) {
            const names = zoneGaps.filter(g => fresh.includes(g.key)).map(g => g.zone);
            notify('warn', `${fresh.length} zona(s) AEMET nueva(s) sin CP: ${names.slice(0, 3).join(', ')}${names.length > 3 ? ' …' : ''} — revísalas en Códigos postales`);
        }
    }, [zoneGaps, gapsLoading, postal.length]);

    /* ── SERIES TEMPORALES (Fase 3) ── */
    const notifDaily = useMemo<BarPoint[]>(() => {
        const buckets = new Map<string, number>();
        for (const l of logs30) {
            const k = dayKey(l.created_at);
            buckets.set(k, (buckets.get(k) || 0) + 1);
        }
        const pts: BarPoint[] = [];
        for (let i = 29; i >= 0; i--) {
            const d = new Date(Date.now() - i * 86400e3);
            const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            pts.push({ label: `${d.getDate()}/${d.getMonth() + 1}`, value: buckets.get(k) || 0 });
        }
        return pts;
    }, [logs30]);

    const userWeekly = useMemo<BarPoint[]>(() => {
        const now = new Date();
        const starts: number[] = [];
        const labels: string[] = [];
        for (let i = 11; i >= 0; i--) {
            const s = weekStart(new Date(now.getTime() - i * 7 * 86400e3));
            starts.push(s.getTime());
            labels.push(`${s.getDate()}/${s.getMonth() + 1}`);
        }
        const counts = new Array(12).fill(0);
        for (const u of users) {
            const d = parseV(u.createdAt);
            if (!d) continue;
            const idx = starts.indexOf(weekStart(d).getTime());
            if (idx >= 0) counts[idx]++;
        }
        return starts.map((_, i) => ({ label: labels[i], value: counts[i] }));
    }, [users]);

    const logs30Stats = useMemo(() => {
        const s = { email: 0, telegram: 0, push: 0, total: logs30.length };
        for (const l of logs30) {
            if (l.type === 'email') s.email++;
            else if (l.type === 'telegram') s.telegram++;
            else if (l.type === 'push') s.push++;
        }
        return s;
    }, [logs30]);

    const auditEntries = useMemo(() => parseAudit(cfg.admin_audit_log), [cfg.admin_audit_log]);

    /* ── BUSCADOR GLOBAL (Fase 5) ── */
    const computeGResults = (): { group: string; items: { id: string; label: string; sub?: string; icon: string; go: () => void }[] }[] | null => {
        const q = gSearch.trim().toLowerCase();
        if (!gOpen || q.length < 2) return null;
        const res: { group: string; items: { id: string; label: string; sub?: string; icon: string; go: () => void }[] }[] = [];

        const us = users.filter(u =>
            (u.email || '').toLowerCase().includes(q) || (u.name || '').toLowerCase().includes(q) || (u.postalCode || '').includes(q),
        ).slice(0, 4).map(u => ({
            id: u.id, label: u.name || u.email, sub: `${u.email}${u.postalCode ? ` · CP ${u.postalCode}` : ''}`, icon: 'person',
            go: () => { goto('usuarios'); setSearch(''); setUserFilter('all'); setUserProv(''); setSelUser(u); setGOpen(false); setGSearch(''); },
        }));
        if (us.length) res.push({ group: 'Usuarios', items: us });

        const als = alerts.filter(a =>
            (a.event || '').toLowerCase().includes(q) || (a.area_desc || '').toLowerCase().includes(q),
        ).slice(0, 4).map(a => ({
            id: a.id, label: a.event, sub: a.area_desc || 'España', icon: 'warning',
            // Un solo lanzamiento: antes goto('alertas') + loadWeather(true, …)
            // disparaban DOS peticiones simultáneas con resultados pisándose
            go: () => {
                const form = { ...wForm, area: a.area_desc ? a.area_desc.split(';')[0].trim() : '', active: 'true' };
                setWForm(f => ({ ...f, area: form.area, active: 'true' }));
                setTab('alertas');
                setOpenAlert(null);
                void loadWeather(true, form);
                setGOpen(false); setGSearch('');
            },
        }));
        if (als.length) res.push({ group: 'Alertas', items: als });

        const cps = postal.filter(p =>
            (p.postal_code || '').includes(q) || (p.aemet_zone_name || '').toLowerCase().includes(q),
        ).slice(0, 4).map(p => ({
            id: p.postal_code, label: `${p.postal_code} · ${p.aemet_zone_name}`, sub: p.province, icon: 'pin_drop',
            go: () => { goto('codigos'); setPostalSearch(p.postal_code); setGOpen(false); setGSearch(''); },
        }));
        if (cps.length) res.push({ group: 'Códigos postales', items: cps });

        return res;
    };

    const gResults = computeGResults();

    // Zona en modo manual: elegido a mano o porque la zona actual no existe aún en la base
    const useManualZone = !!postalModal &&
        (postalModal.customZone === true || (!!postalModal.zone && !uniqueZones.includes(postalModal.zone)));

    /* ══════════ LOGIN ══════════ */
    if (!token) {
        return (
            <div className="min-h-screen bg-canvas flex items-center justify-center p-5 font-['Hanken_Grotesk',sans-serif]">
                <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .35 }} className="w-full max-w-[420px] flex flex-col gap-6">
                    <header className="flex flex-col items-center text-center gap-3">
                        <div className="w-16 h-16 bg-gradient-to-br from-brand to-brand-500 rounded-2xl flex items-center justify-center shadow-lg">
                            <span className="material-symbols-outlined text-white" style={{ fontSize: 34 }}>admin_panel_settings</span>
                        </div>
                        <h1 className="text-2xl font-extrabold text-brand-ink tracking-tight">Panel de Administración</h1>
                        <p className="text-sm text-ink-700">Acceso restringido · MeteoAlerta España</p>
                    </header>

                    <section className="bg-surface rounded-3xl shadow-xl border border-surface-2 p-6">
                        <form onSubmit={handleLogin} className="flex flex-col gap-4">
                            {loginError && (
                                <div className="bg-[var(--err-tint)] border border-[var(--err-border)] rounded-xl px-4 py-3 flex items-start gap-2">
                                    <span className="material-symbols-outlined text-[var(--err-ink)]" style={{ fontSize: 18 }}>error</span>
                                    <p className="text-xs text-[var(--err-ink)]">{loginError}</p>
                                </div>
                            )}
                            <Field label="Usuario">
                                <div className="relative group">
                                    <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-500 group-focus-within:text-brand-ink transition-colors">person</span>
                                    <input id="admin-user" type="text" required autoComplete="username" value={username} onChange={e => setUsername(e.target.value)}
                                        className="w-full h-12 pl-11 pr-4 rounded-xl border border-line bg-canvas text-sm outline-none transition-all focus:border-brand focus:ring-2 focus:ring-brand/20" placeholder="Tu usuario" />
                                </div>
                            </Field>
                            <Field label="Contraseña">
                                <div className="relative group">
                                    <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-500 group-focus-within:text-brand-ink transition-colors">lock</span>
                                    <input id="admin-pass" type="password" required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)}
                                        className="w-full h-12 pl-11 pr-4 rounded-xl border border-line bg-canvas text-sm outline-none transition-all focus:border-brand focus:ring-2 focus:ring-brand/20" placeholder="••••••••" />
                                </div>
                            </Field>
                            <button type="submit" disabled={loginLoading}
                                className={`${BTN} h-12 w-full mt-1 bg-gradient-to-r from-brand to-brand-500 text-white text-sm shadow-md hover:brightness-110`}>
                                {loginLoading
                                    ? <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                    : <><span className="material-symbols-outlined" style={{ fontSize: 18 }}>login</span>Entrar al panel</>}
                            </button>
                        </form>
                    </section>
                    <div className="text-center flex items-center justify-center flex-wrap gap-x-4 gap-y-2">
                        <Link to="/" className="text-sm text-brand-ink font-bold hover:underline">← Volver a la app</Link>
                        <span className="text-ink-500" aria-hidden="true">·</span>
                        <button type="button" onClick={() => setManualOpen(true)}
                            className="text-sm text-brand-ink font-bold hover:underline flex items-center gap-1">
                            <span className="material-symbols-outlined" style={{ fontSize: 16 }}>menu_book</span>
                            Ver el manual
                        </button>
                    </div>
                    <AnimatePresence>
                        {manualOpen && <AdminManual onClose={closeManual} />}
                    </AnimatePresence>
                </motion.div>
            </div>
        );
    }

    /* ══════════ PANELES DE PESTAÑAS ══════════ */

    const runServiceTest = async (svc: ServiceHealth) => {
        if (!svc.test) return;
        if (svc.test.confirm) {
            const ok = await askConfirm('Ejecutar test con envío real', svc.test.confirm, { confirmLabel: 'Ejecutar' });
            if (!ok) return;
        }
        if (svc.id === 'twitter') {
            void runTwitterIntent();
            return;
        }
        void runTest(svc.test.id, svc.test.path);
    };

    const renderPanel = () => {
        const activeAlerts = alerts.slice(0, 6);
        return (
            <div className="space-y-5">
                {panelError && (
                    <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}
                        className="bg-[var(--err-tint)] border border-[var(--err-border)] rounded-2xl px-4 sm:px-5 py-3.5 flex flex-wrap items-center gap-3">
                        <span className="w-9 h-9 rounded-xl bg-surface flex items-center justify-center flex-shrink-0">
                            <span className="material-symbols-outlined text-[var(--err-ink)]" style={{ fontSize: 20 }}>cloud_off</span>
                        </span>
                        <div className="flex-1 min-w-[200px]">
                            <p className="text-xs font-extrabold text-[var(--err-ink)]">Datos parciales</p>
                            <p className="text-xs text-ink-500">{panelError}</p>
                        </div>
                        <button onClick={() => void loadPanel(true)} disabled={panelLoading}
                            className={`${BTN} px-3.5 py-2 bg-surface border border-line text-ink-700 hover:border-brand/60 hover:text-brand-ink`}>
                            <span className="material-symbols-outlined" style={{ fontSize: 15 }}>refresh</span>Reintentar
                        </button>
                    </motion.div>
                )}

                {downServices.length > 0 && (
                    <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}
                        className="bg-[var(--err-tint)] border border-[var(--err-border)] rounded-2xl px-4 sm:px-5 py-3.5 flex flex-wrap items-center gap-3">
                        <span className="w-9 h-9 rounded-xl bg-surface flex items-center justify-center flex-shrink-0">
                            <span className="material-symbols-outlined text-[var(--err-ink)]" style={{ fontSize: 20 }}>error</span>
                        </span>
                        <div className="flex-1 min-w-[200px]">
                            <p className="text-xs font-extrabold text-[var(--err-ink)]">
                                {downServices.length} servicio{downServices.length > 1 ? 's' : ''} caído{downServices.length > 1 ? 's' : ''}
                            </p>
                            <p className="text-xs text-ink-500">{downServices.map(s => s.label).join(' · ')}</p>
                        </div>
                        <button onClick={() => goto('tests')}
                            className={`${BTN} px-3.5 py-2 bg-surface border border-line text-ink-700 hover:border-brand/60 hover:text-brand-ink`}>
                            <span className="material-symbols-outlined" style={{ fontSize: 15 }}>science</span>Probar ahora
                        </button>
                    </motion.div>
                )}

                {postal.length > 0 && coverage.unmapped.length > 0 && (
                    <motion.button initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} onClick={() => goto('codigos')}
                        className="w-full bg-[var(--warn-tint)] border border-[var(--warn-border)] rounded-2xl px-4 sm:px-5 py-3 flex items-center gap-3 text-left hover:brightness-[0.98] dark:hover:brightness-110 transition-all">
                        <span className="w-8 h-8 rounded-lg bg-surface flex items-center justify-center flex-shrink-0">
                            <span className="material-symbols-outlined text-[var(--warn-ink)]" style={{ fontSize: 18 }}>coverage</span>
                        </span>
                        <div className="flex-1 min-w-0">
                            <p className="text-xs font-extrabold text-[var(--warn-ink)]">
                                {coverage.unmapped.length} alerta{coverage.unmapped.length > 1 ? 's' : ''} activa{coverage.unmapped.length > 1 ? 's' : ''} sin códigos postales que la reciban
                            </p>
                            <p className="text-xs text-ink-500 truncate">Cobertura actual: {coverage.pct}% de las alertas · pulsa para revisar el mapeo</p>
                        </div>
                        <span className="material-symbols-outlined text-[var(--warn-ink)] flex-shrink-0" style={{ fontSize: 18 }}>arrow_forward</span>
                    </motion.button>
                )}

                <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
                    <StatCard icon="warning" color={STAT_GRAD.orange} label="Alertas activas" value={wStats.total || alerts.length} hint="AEMET en tiempo real" />
                    <StatCard icon="group" color={STAT_GRAD.brand} label="Usuarios" value={stats?.total ?? '—'}
                        hint={stats ? `${stats.verified} verificados` : 'cargando'} spark={userWeekly.map(w => w.value)} sparkColor={ADMIN_HEX.brand} />
                    <StatCard icon="notifications" color={STAT_GRAD.cyan} label="Notificaciones" value={lStats.total}
                        hint={`${lStats.telegram} telegram · ${lStats.email} email · ${lStats.push} push`} spark={notifDaily.map(p => p.value)} sparkColor={ADMIN_HEX.cyan} />
                    <StatCard icon="wb_twilight" color={STAT_GRAD.green} label="Previsión diaria" value={cfg.daily_forecast_time || '—'} hint={`Último: ${cfg.last_daily_sent_id || 'ninguno'}`} />
                </div>

                <div className="grid lg:grid-cols-5 gap-5">
                    <div className="lg:col-span-3 space-y-5">
                        <Card icon="warning" title="Alertas activas" sub="Pulsa una fila para ver el detalle completo"
                            action={<button onClick={() => goto('alertas')} className={`${BTN} px-3 py-2 bg-surface-3 text-ink-700 hover:bg-surface-2`}>Ver todas</button>}>
                            {panelLoading ? <Loading rows={4} text="Cargando alertas activas..." /> : activeAlerts.length === 0 ? (
                                <Empty icon="weather_sunny" title="Sin alertas activas" sub="Todo tranquilo por ahora" />
                            ) : (
                                <div className="flex flex-col gap-2.5">
                                    {activeAlerts.map(a => {
                                        const s = sev(a.severity);
                                        return (
                                            <div key={a.id} className="flex items-center gap-3 p-3 rounded-xl border border-line/30 bg-canvas hover:border-brand/40 transition-colors">
                                                <span className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: s.bg }}>
                                                    <span className="material-symbols-outlined" style={{ fontSize: 19, color: s.fg }}>{s.icon}</span>
                                                </span>
                                                <div className="min-w-0 flex-1">
                                                    <p className="text-sm font-bold text-ink truncate">{a.event}</p>
                                                    <p className="text-xs text-ink-500 truncate">{a.area_desc || 'España'}</p>
                                                </div>
                                                <span className="text-[11px] font-extrabold px-2 py-1 rounded-full flex-shrink-0" style={{ background: s.bg, color: s.fg }}>{s.label}</span>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </Card>

                        <Card icon="monitor_heart" title="Servicios automatizados" sub="Qué hace cada tarea programada, cuándo se ejecutó por última vez y si está en marcha">
                            <div className="grid sm:grid-cols-2 gap-4">
                                {services.map(svc => {
                                    const res = svc.test ? testResult[svc.test.id] : undefined;
                                    return (
                                        <div key={svc.id} className="p-5 rounded-2xl bg-canvas border border-line/40 min-w-0 flex flex-col gap-3">
                                            <div className="flex items-start gap-3 min-w-0">
                                                <span className="w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: `${svc.color}1f` }}>
                                                    <span className="material-symbols-outlined" style={{ fontSize: 23, color: svc.color }}>{svc.icon}</span>
                                                </span>
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <p className="text-sm font-extrabold text-ink truncate">{svc.label}</p>
                                                        <HealthBadge state={svc.state} />
                                                    </div>
                                                    <p className="text-xs font-bold text-ink-700 mt-1">
                                                        Última ejecución: <span className="text-ink font-extrabold">{rel(svc.last)}</span>
                                                        <span className="text-ink-500 font-medium"> · {fmtDT(svc.last)}</span>
                                                    </p>
                                                </div>
                                            </div>
                                            <p className="text-xs text-ink-500 leading-relaxed">{svc.desc}</p>
                                            <p className="text-xs text-ink-700 font-semibold flex items-center gap-1.5 mt-auto">
                                                <span className="material-symbols-outlined text-brand-ink" style={{ fontSize: 14 }}>schedule</span>
                                                {svc.hint}
                                            </p>
                                            <div className="flex items-center gap-2">
                                                <button onClick={() => runServiceTest(svc)} disabled={!svc.test || res?.loading}
                                                    className={`${BTN} h-9 px-4 bg-surface border border-line text-ink-700 hover:border-brand/60 hover:text-brand-ink hover:shadow-sm`}>
                                                    {res?.loading
                                                        ? <span className="inline-flex items-center gap-2"><span className="w-3.5 h-3.5 border-2 border-brand/30 border-t-brand rounded-full animate-spin" />Probando…</span>
                                                        : <><span className="material-symbols-outlined" style={{ fontSize: 15 }}>bolt</span>Probar ahora</>}
                                                </button>
                                            </div>
                                            {res && !res.loading && (
                                                <p className={`text-xs font-semibold px-3 py-2 rounded-xl border break-words ${res.ok
                                                    ? 'bg-[var(--ok-tint)] text-[var(--ok-ink)] border-[var(--ok-border)]'
                                                    : 'bg-[var(--err-tint)] text-[var(--err-ink)] border-[var(--err-border)]'}`}>
                                                    {res.ok ? '✓ ' : '✗ '}{res.msg.replace(/\s+/g, ' ').slice(0, 160)}
                                                </p>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </Card>

                        <Card icon="insights" title="Tendencias" sub="Últimos 30 días de notificaciones y altas de usuarios por semana">
                            <div className="grid md:grid-cols-2 gap-5">
                                <div className="min-w-0">
                                    <div className="flex items-center justify-between gap-2 mb-3">
                                        <p className="text-xs font-extrabold text-ink-700">Notificaciones · 30 días</p>
                                        <div className="flex items-center gap-2.5 flex-wrap justify-end">
                                            <span className="flex items-center gap-1 text-xs font-bold text-ink-500"><span className="w-2 h-2 rounded-sm" style={{ background: ADMIN_HEX.email }} />{logs30Stats.email} email</span>
                                            <span className="flex items-center gap-1 text-xs font-bold text-ink-500"><span className="w-2 h-2 rounded-sm" style={{ background: ADMIN_HEX.telegram }} />{logs30Stats.telegram} tg</span>
                                            <span className="flex items-center gap-1 text-xs font-bold text-ink-500"><span className="w-2 h-2 rounded-sm" style={{ background: ADMIN_HEX.push }} />{logs30Stats.push} push</span>
                                        </div>
                                    </div>
                                    <BarChart data={notifDaily} color={ADMIN_HEX.cyan} />
                                </div>
                                <div className="min-w-0 md:border-l md:border-line/30 md:pl-5">
                                    <div className="flex items-center justify-between gap-2 mb-3">
                                        <p className="text-xs font-extrabold text-ink-700">Altas de usuarios · 12 semanas</p>
                                        <p className="text-[11px] font-bold text-ink-500">{userWeekly.reduce((n, w) => n + w.value, 0)} nuevos</p>
                                    </div>
                                    <BarChart data={userWeekly} color={ADMIN_HEX.brand} />
                                </div>
                            </div>
                        </Card>

                        <Card icon="donut_small" title="Distribución de alertas activas" sub="Reparto por nivel de severidad según AEMET">
                            {alerts.length === 0 ? (
                                <Empty icon="weather_sunny" title="Sin alertas activas" />
                            ) : (
                                <DonutChart
                                    centerValue={wStats.total || alerts.length}
                                    centerLabel="activas"
                                    slices={[
                                        { label: 'Extremas', value: wStats.extreme, color: ADMIN_HEX.err },
                                        { label: 'Severas', value: wStats.severe, color: ADMIN_HEX.severe },
                                        { label: 'Moderadas', value: wStats.moderate, color: ADMIN_HEX.warn },
                                        { label: 'Leves', value: wStats.minor, color: ADMIN_HEX.minor },
                                    ]}
                                />
                            )}
                        </Card>
                    </div>

                    <div className="lg:col-span-2">
                        <Card icon="notifications" title="Actividad reciente" sub="Últimas notificaciones enviadas"
                            action={<button onClick={() => goto('notificaciones')} className={`${BTN} px-3 py-2 bg-surface-3 text-ink-700 hover:bg-surface-2`}>Historial</button>}>
                            {panelLoading ? <Loading rows={4} text="Cargando actividad reciente..." /> : logs.length === 0 ? (
                                <Empty icon="notifications_off" title="Sin notificaciones" />
                            ) : (
                                <div className="flex flex-col gap-2">
                                    {logs.map(l => {
                                        const c = ch(l.type);
                                        return (
                                            <div key={l.id} className="flex items-start gap-2.5 p-2.5 rounded-xl hover:bg-canvas transition-colors">
                                                <span className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5" style={{ background: c.bg }}>
                                                    <span className="material-symbols-outlined" style={{ fontSize: 15, color: c.fg }}>{c.icon}</span>
                                                </span>
                                                <div className="min-w-0 flex-1">
                                                    <p className="text-xs font-bold text-ink truncate">{l.users?.email || l.recipient || '—'}</p>
                                                    <p className="text-[11px] text-ink-500 truncate">{l.alert_id || c.label}</p>
                                                </div>
                                                <span className="text-[11px] text-ink-500 flex-shrink-0">{rel(l.created_at)}</span>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </Card>
                    </div>
                </div>
            </div>
        );
    };

    const renderAlertas = () => {
        const q = alertQuery.trim().toLowerCase();
        const alertList = q
            ? alerts.filter(a => `${a.event} ${a.area_desc || ''} ${a.headline || ''} ${a.aemet_id || a.id}`.toLowerCase().includes(q))
            : alerts;
        const shown = alertList.slice(0, alertLimit);
        return (
        <div className="space-y-5">
            <Card icon="filter_alt" title="Filtros" sub="Busca por zona o tipo de fenómeno (búsqueda parcial)">
                <div className="grid sm:grid-cols-2 xl:grid-cols-5 gap-3 items-end">
                    <Field label="Severidad">
                        <select value={wForm.severity} onChange={e => setWForm(f => ({ ...f, severity: e.target.value }))} className={inputCls}>
                            <option value="">Todas</option><option value="Extreme">Extrema</option><option value="Severe">Severa</option>
                            <option value="Moderate">Moderada</option><option value="Minor">Leve</option>
                        </select>
                    </Field>
                    <Field label="Estado">
                        <select value={wForm.active} onChange={e => setWForm(f => ({ ...f, active: e.target.value }))} className={inputCls}>
                            <option value="true">Activas</option><option value="false">Archivadas</option>
                        </select>
                    </Field>
                    <Field label="Zona">
                        <input type="text" value={wForm.area} onChange={e => setWForm(f => ({ ...f, area: e.target.value }))}
                            placeholder="Ej: costa, A Mariña..." className={inputCls} />
                    </Field>
                    <Field label="Máx. resultados">
                        <input type="number" min={1} max={500} value={wForm.limit} onChange={e => setWForm(f => ({ ...f, limit: e.target.value }))} className={inputCls} />
                    </Field>
                    <button onClick={() => loadWeather(true, wForm)} disabled={alertsLoading}
                        className={`${BTN} h-11 px-5 bg-brand text-white shadow hover:brightness-110`}>
                        {alertsLoading ? 'Buscando...' : <><span className="material-symbols-outlined" style={{ fontSize: 16 }}>search</span>Buscar</>}
                    </button>
                </div>
            </Card>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <StatChip label="Extremas" value={wStats.extreme} color={ADMIN_HEX.err} />
                <StatChip label="Severas" value={wStats.severe} color={ADMIN_HEX.severe} />
                <StatChip label="Moderadas" value={wStats.moderate} color={ADMIN_HEX.warn} />
                <StatChip label="Leves" value={wStats.minor} color={ADMIN_HEX.minor} />
                <StatChip label="Total" value={wStats.total} color={ADMIN_HEX.neutral} />
            </div>

            <Card icon="warning" title="Alertas meteorológicas" sub={`${alertList.length} de ${alerts.length} resultados · pulsa una fila para desplegar`} pad={false}>
                <div className="p-4 border-b border-line/30">
                    <SearchBox value={alertQuery} onChange={v => { setAlertQuery(v); setAlertLimit(20); }}
                        placeholder="Buscar por título, zona o ID..." />
                </div>
                {weatherError && (
                    <div className="mx-4 mt-4 bg-[var(--err-tint)] border border-[var(--err-border)] rounded-xl px-4 py-3 flex items-center gap-2">
                        <span className="material-symbols-outlined text-[var(--err-ink)]" style={{ fontSize: 17 }}>error</span>
                        <p className="text-xs text-[var(--err-ink)] flex-1">No se pudieron cargar las alertas: {weatherError}</p>
                        <button onClick={() => loadWeather(true, wForm)} disabled={alertsLoading}
                            className={`${BTN} px-3 py-1.5 bg-surface border border-line text-ink-700 hover:border-brand/60`}>
                            {alertsLoading ? 'Reintentando…' : 'Reintentar'}
                        </button>
                    </div>
                )}
                {alertsLoading ? <Loading rows={5} text="Consultando el servicio AEMET..." /> : alerts.length === 0 ? (
                    <Empty icon="weather_sunny" title="Sin resultados" sub="Prueba a cambiar los filtros de búsqueda" />
                ) : alertList.length === 0 ? (
                    <Empty icon="search_off" title="Sin coincidencias" sub={`Ninguna alerta coincide con "${alertQuery}"`} />
                ) : (
                    <div className="divide-y divide-line/20">
                        {shown.map(a => {
                            const s = sev(a.severity);
                            const open = openAlert === a.id;
                            return (
                                <div key={a.id}>
                                    <button onClick={() => setOpenAlert(open ? null : a.id)}
                                        className="w-full text-left px-5 py-3.5 flex items-center gap-3 hover:bg-canvas transition-colors">
                                        <span className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: s.bg }}>
                                            <span className="material-symbols-outlined" style={{ fontSize: 19, color: s.fg }}>{s.icon}</span>
                                        </span>
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <p className="text-sm font-bold text-ink">{a.event}</p>
                                                <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full" style={{ background: s.bg, color: s.fg }}>{s.label}</span>
                                            </div>
                                            <p className="text-xs text-ink-500 truncate">{a.area_desc || 'España'}</p>
                                        </div>
                                        <div className="text-right flex-shrink-0 hidden sm:block">
                                            <p className={`text-xs font-bold ${expiresSoon(a.expires) ? 'text-[var(--warn-ink)]' : 'text-ink-500'}`}>{expiresSoon(a.expires) ? '⚡ ' : ''}Expira {fmtDT(a.expires)}</p>
                                            <p className="text-[11px] text-ink-500">Recibida {rel(a.created_at)}</p>
                                        </div>
                                        <span className="material-symbols-outlined text-ink-500 transition-transform" style={{ fontSize: 20, transform: open ? 'rotate(180deg)' : 'none' }}>expand_more</span>
                                    </button>
                                    <AnimatePresence initial={false}>
                                        {open && (
                                            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                                                transition={{ duration: .22 }} className="overflow-hidden bg-canvas">
                                                <div className="px-5 py-4 grid md:grid-cols-2 gap-4 border-t border-line/30">
                                                    <div>
                                                        <p className="text-[11px] font-bold uppercase tracking-wider text-ink-500 mb-1">Descripción</p>
                                                        <p className="text-xs text-ink-700 leading-relaxed">{a.description || '—'}</p>
                                                    </div>
                                                    <div>
                                                        <p className="text-[11px] font-bold uppercase tracking-wider text-ink-500 mb-1">Instrucciones</p>
                                                        <p className="text-xs text-ink-700 leading-relaxed">{a.instruction || '—'}</p>
                                                    </div>
                                                    <div className="md:col-span-2 flex flex-wrap gap-4 text-xs text-ink-500">
                                                        <span><strong className="text-ink-700">Efectiva:</strong> {fmtDT(a.effective)}</span>
                                                        <span><strong className="text-ink-700">Expira:</strong> {fmtDT(a.expires)}</span>
                                                        <span className="font-mono"><strong className="font-sans text-ink-700">ID:</strong> {a.aemet_id || a.id}</span>
                                                    </div>
                                                    <div className="md:col-span-2">
                                                        <button onClick={() => {
                                                            if (postal.length === 0 && !postalProgress.loading) void loadPostalCodes();
                                                            if (users.length === 0 && !usersLoading) void loadUsers();
                                                            setPreviewAlert(a);
                                                        }}
                                                            className={`${BTN} px-3.5 py-2 bg-brand text-white shadow hover:brightness-110`}>
                                                            <span className="material-symbols-outlined" style={{ fontSize: 15 }}>groups</span>Ver quién la recibe
                                                        </button>
                                                    </div>
                                                </div>
                                            </motion.div>
                                        )}
                                    </AnimatePresence>
                                </div>
                            );
                        })}
                    </div>
                )}
                {alertList.length > shown.length && (
                    <div className="px-5 py-3.5 border-t border-line/20 bg-canvas flex items-center justify-between gap-3 flex-wrap">
                        <p className="text-xs text-ink-500">
                            Mostrando {shown.length} de {alertList.length} alertas
                        </p>
                        <button onClick={() => setAlertLimit(l => l + 20)}
                            className={`${BTN} px-4 py-2 bg-surface-3 text-ink-700 hover:bg-surface-2`}>
                            <span className="material-symbols-outlined" style={{ fontSize: 15 }}>expand_more</span>
                            Mostrar 20 más
                        </button>
                    </div>
                )}
            </Card>
        </div>
        );
    };

    const renderLogs = () => (
        <div className="space-y-5">
            <Card icon="filter_alt" title="Filtros" sub="Filtra el historial de notificaciones enviadas">
                <div className="grid sm:grid-cols-2 xl:grid-cols-5 gap-3 items-end">
                    <Field label="Canal">
                        <select value={lForm.type} onChange={e => setLForm(f => ({ ...f, type: e.target.value }))} className={inputCls}>
                            <option value="">Todos</option><option value="email">Email</option>
                            <option value="telegram">Telegram</option><option value="push">Push</option>
                        </select>
                    </Field>
                    <Field label="Desde">
                        <input type="date" value={lForm.from} onChange={e => setLForm(f => ({ ...f, from: e.target.value }))} className={inputCls} />
                    </Field>
                    <Field label="Hasta">
                        <input type="date" value={lForm.to} onChange={e => setLForm(f => ({ ...f, to: e.target.value }))} className={inputCls} />
                    </Field>
                    <Field label="Máx. resultados">
                        <input type="number" min={1} max={500} value={lForm.limit} onChange={e => setLForm(f => ({ ...f, limit: e.target.value }))} className={inputCls} />
                    </Field>
                    <button onClick={() => loadLogs(true, lForm)} disabled={logsLoading}
                        className={`${BTN} h-11 px-5 bg-brand text-white shadow hover:brightness-110`}>
                        {logsLoading ? 'Buscando...' : <><span className="material-symbols-outlined" style={{ fontSize: 16 }}>search</span>Buscar</>}
                    </button>
                </div>
            </Card>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <StatChip label="Email" value={lStats.email} color={ADMIN_HEX.minor} />
                <StatChip label="Telegram" value={lStats.telegram} color={ADMIN_HEX.telegram} />
                <StatChip label="Push" value={lStats.push} color={ADMIN_HEX.push} />
                <StatChip label="Total" value={lStats.total} color={ADMIN_HEX.neutral} />
            </div>

            <Card icon="notifications" title="Historial de notificaciones" sub={`${logs.length} registros mostrados`} pad={false}>
                {logsError && (
                    <div className="mx-4 mt-4 bg-[var(--err-tint)] border border-[var(--err-border)] rounded-xl px-4 py-3 flex items-center gap-2">
                        <span className="material-symbols-outlined text-[var(--err-ink)]" style={{ fontSize: 17 }}>error</span>
                        <p className="text-xs text-[var(--err-ink)] flex-1">No se pudo cargar el historial: {logsError}</p>
                        <button onClick={() => loadLogs(true, lForm)} disabled={logsLoading}
                            className={`${BTN} px-3 py-1.5 bg-surface border border-line text-ink-700 hover:border-brand/60`}>
                            {logsLoading ? 'Reintentando…' : 'Reintentar'}
                        </button>
                    </div>
                )}
                {logsLoading ? <Loading rows={5} text="Cargando notificaciones..." /> : (
                    <DataTable<NotifLog>
                        columns={[
                            {
                                key: 'fecha', label: 'Fecha y hora', className: 'whitespace-nowrap',
                                sortValue: l => l.created_at,
                                render: l => <span className="text-xs text-ink-700">{fmtDT(l.created_at)}</span>,
                            },
                            {
                                key: 'canal', label: 'Canal',
                                sortValue: l => l.type,
                                render: l => {
                                    const c = ch(l.type);
                                    return (
                                        <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold px-2.5 py-1 rounded-full" style={{ background: c.bg, color: c.fg }}>
                                            <span className="material-symbols-outlined" style={{ fontSize: 13 }}>{c.icon}</span>{c.label}
                                        </span>
                                    );
                                },
                            },
                            {
                                key: 'destinatario', label: 'Destinatario',
                                sortValue: l => l.users?.email || l.recipient || '',
                                render: l => (
                                    <div className="min-w-0">
                                        <p className="font-bold text-ink text-xs truncate max-w-[180px]">{l.users?.email || l.recipient || '—'}</p>
                                        {l.users?.name && <p className="text-[11px] text-ink-500">{l.users.name}</p>}
                                    </div>
                                ),
                            },
                            {
                                key: 'alerta', label: 'Asunto / Alerta', className: 'hidden md:table-cell font-mono',
                                sortValue: l => l.alert_id || '',
                                render: l => <span className="text-xs text-ink-500 truncate max-w-[260px] block">{l.alert_id || '—'}</span>,
                            },
                        ]}
                        rows={logs}
                        rowKey={l => l.id}
                        pageSize={50}
                        emptyIcon="notifications_off"
                        emptyTitle="Sin registros"
                        emptySub="No hay notificaciones con ese filtro"
                        footer={(shown, total) => `${shown} en esta página · ${total} registros mostrados · ${lStats.total} en total`}
                    />
                )}
            </Card>
        </div>
    );

    const exportUsersCsv = () => {
        if (filteredUsers.length === 0) { notify('err', 'No hay usuarios para exportar'); return; }
        const rows: (string | number)[][] = [
            ['Nombre', 'Email', 'Teléfono', 'Código postal', 'Verificado', 'Idioma', 'Alta', 'Severidades', 'Eventos'],
            ...filteredUsers.map(u => [
                u.name || '', u.email, u.phone || '', u.postalCode || '',
                u.isVerified ? 'Sí' : 'No', u.language || '', fmtD(u.createdAt),
                u.preferredSeverities.join(' | '), u.preferredEventTypes.join(' | '),
            ]),
        ];
        downloadCsv(`usuarios-meteoalerta-${new Date().toISOString().slice(0, 10)}.csv`, rows);
        logAudit(`Exportados ${filteredUsers.length} usuarios a CSV`);
        notify('ok', `CSV con ${filteredUsers.length} usuarios descargado`);
    };

    const renderUsuarios = () => {
        const counts = {
            all: users.length,
            verified: users.filter(u => u.isVerified).length,
            unverified: users.filter(u => !u.isVerified).length,
            withcp: users.filter(u => u.postalCode).length,
            nocp: users.filter(u => !u.postalCode).length,
        };
        const chipCls = (active: boolean) =>
            `px-3 py-1.5 rounded-full text-xs font-bold border transition-all ${active
                ? 'bg-brand text-white border-brand shadow-sm'
                : 'bg-surface text-ink-700 border-line hover:border-brand/50 hover:text-brand-ink'}`;
        const hasFilters = userFilter !== 'all' || !!userProv || !!search;
        return (
            <div className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <StatCard icon="group" color={STAT_GRAD.brand} label="Usuarios totales" value={stats?.total ?? '—'}
                        spark={userWeekly.map(w => w.value)} sparkColor={ADMIN_HEX.brand} />
                    <StatCard icon="verified_user" color={STAT_GRAD.green} label="Verificados" value={stats?.verified ?? '—'} />
                    <StatCard icon="markunread_mailbox" color={STAT_GRAD.orange} label="Con código postal" value={stats?.withPostalCode ?? '—'} />
                </div>

                <Card icon="person_search" title="Usuarios registrados" sub="Busca por nombre, email o código postal · pulsa una fila para ver la ficha" pad={false}
                    action={
                        <div className="flex gap-2">
                            <button onClick={() => loadUsers(true)} disabled={usersLoading} className={`${BTN} px-3 py-2 bg-surface-3 text-ink-700 hover:bg-surface-2`}>
                                <span className="material-symbols-outlined" style={{ fontSize: 15 }}>refresh</span>Recargar
                            </button>
                            <button onClick={exportUsersCsv} disabled={filteredUsers.length === 0}
                                className={`${BTN} px-3.5 py-2 bg-[var(--ok)] text-white shadow hover:brightness-110`}>
                                <span className="material-symbols-outlined" style={{ fontSize: 15 }}>download</span>CSV
                            </button>
                        </div>
                    }>
                    <div className="flex flex-col gap-3 p-4 border-b border-line/30">
                        <SearchBox value={search} onChange={setSearch} placeholder="Buscar por nombre, email o código postal..." />
                        <div className="flex items-center gap-2 flex-wrap">
                            {([
                                ['all', 'Todos'], ['verified', 'Verificados'], ['unverified', 'Sin verificar'],
                                ['withcp', 'Con CP'], ['nocp', 'Sin CP'],
                            ] as const).map(([id, label]) => (
                                <button key={id} onClick={() => setUserFilter(id)} className={chipCls(userFilter === id)}>
                                    {label} <span className={userFilter === id ? 'text-white/70' : 'text-ink-500'}>({counts[id]})</span>
                                </button>
                            ))}
                            {provinceOptions.length > 0 ? (
                                <select value={userProv} onChange={e => setUserProv(e.target.value)}
                                    className="h-8 pl-2.5 pr-8 rounded-full border border-line bg-surface text-xs font-bold text-ink-700 outline-none focus:border-brand cursor-pointer">
                                    <option value="">Provincia (todas)</option>
                                    {provinceOptions.map(([pref, name]) => <option key={pref} value={pref}>{name}</option>)}
                                </select>
                            ) : (
                                <button onClick={() => void loadPostalCodes()} disabled={postalProgress.loading}
                                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border border-dashed transition-all ${postalProgress.loading
                                        ? 'text-ink-500 border-line cursor-wait'
                                        : 'text-brand-ink border-brand/50 hover:bg-brand/5'}`}>
                                    <span className="material-symbols-outlined" style={{ fontSize: 13 }}>download</span>
                                    {postalProgress.loading ? `Cargando CP ${postalProgress.done}/${TOTAL_POSTAL_PAGES}…` : 'Cargar provincias'}
                                </button>
                            )}
                            {hasFilters && (
                                <button onClick={() => { setSearch(''); setUserFilter('all'); setUserProv(''); }}
                                    className="px-3 py-1.5 rounded-full text-xs font-bold text-[var(--err-ink)] bg-[var(--err-tint)] border border-[var(--err-border)] hover:brightness-95 dark:hover:brightness-125 transition-all">
                                    Limpiar filtros
                                </button>
                            )}
                        </div>
                    </div>
                    {usersError && (
                        <div className="mx-4 mt-4 bg-[var(--err-tint)] border border-[var(--err-border)] rounded-xl px-4 py-3 flex items-center gap-2">
                            <span className="material-symbols-outlined text-[var(--err-ink)]" style={{ fontSize: 17 }}>error</span>
                            <p className="text-xs text-[var(--err-ink)]">{usersError}</p>
                        </div>
                    )}
                    {usersLoading ? <Loading rows={5} text="Cargando usuarios..." /> : (
                        <DataTable<AdminUser>
                            columns={[
                                {
                                    key: 'usuario', label: 'Usuario',
                                    sortValue: u => (u.name || u.email || '').toLowerCase(),
                                    render: u => (
                                        <div className="flex items-center gap-2.5">
                                            <div className="w-8 h-8 rounded-full bg-brand/15 flex items-center justify-center text-brand-ink font-bold text-xs flex-shrink-0">
                                                {(u.name || u.email || '?').charAt(0).toUpperCase()}
                                            </div>
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-1.5">
                                                    <p className="font-bold truncate max-w-[180px]">{u.name || '—'}</p>
                                                    {u.isVerified && <span className="material-symbols-outlined text-[var(--ok-ink)] flex-shrink-0" style={{ fontSize: 14 }} title="Verificado">verified</span>}
                                                </div>
                                                <p className="text-xs text-ink-500 truncate max-w-[180px]">{u.email}</p>
                                            </div>
                                        </div>
                                    ),
                                },
                                {
                                    key: 'cp', label: 'Código Postal', className: 'hidden md:table-cell',
                                    sortValue: u => u.postalCode || '',
                                    render: u => <span className="font-mono font-bold text-ink-700">{u.postalCode || '—'}</span>,
                                },
                                {
                                    key: 'alertas', label: 'Alertas', className: 'hidden lg:table-cell',
                                    sortValue: u => u.preferredSeverities.length,
                                    render: u => <span className="text-[11px] font-bold bg-surface-2 text-ink-700 px-2 py-1 rounded-full">{u.preferredSeverities.length} niveles</span>,
                                },
                                {
                                    key: 'alta', label: 'Alta', className: 'hidden lg:table-cell',
                                    sortValue: u => u.createdAt || '',
                                    render: u => <span className="text-xs text-ink-500">{fmtD(u.createdAt)}</span>,
                                },
                                {
                                    key: 'acciones', label: 'Acciones', className: 'text-right',
                                    render: u => (
                                        <button onClick={e => { e.stopPropagation(); handleDeleteUser(u); }}
                                            className={`${BTN} px-3 py-1.5 bg-[var(--err-tint)] hover:brightness-95 dark:hover:brightness-125 text-[var(--err-ink)] ml-auto`}>
                                            <span className="material-symbols-outlined" style={{ fontSize: 14 }}>delete</span><span className="hidden sm:inline">Eliminar</span>
                                        </button>
                                    ),
                                },
                            ]}
                            rows={filteredUsers}
                            rowKey={u => u.id}
                            pageSize={25}
                            onRowClick={u => setSelUser(u)}
                            emptyIcon="group_off"
                            emptyTitle="No se encontraron usuarios"
                            emptySub={hasFilters ? 'Prueba a quitar algún filtro' : undefined}
                            footer={(shown, total) => `${shown} en esta página · ${total} de ${users.length} usuarios · pulsa una fila para abrir la ficha`}
                        />
                    )}
                </Card>
            </div>
        );
    };

    const renderCodigos = () => (
        <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <StatCard icon="pin_drop" color={STAT_GRAD.brand} label="Códigos postales" value={postal.length || '—'}
                    hint={postalProgress.loading ? `Cargando ${postalProgress.done}/${TOTAL_POSTAL_PAGES}` : 'base de datos AEMET'} />
                <StatCard icon="map" color={STAT_GRAD.cyan} label="Zonas AEMET" value={uniqueZones.length || '—'} hint="provincias y zonas costeras" />
                <StatCard icon="location_city" color={STAT_GRAD.orange} label="Provincias" value={uniqueProvinces.length || '—'} />
            </div>

            <PostalTools
                postal={postal}
                onImported={r => logAudit(`Importación CSV de CP: ${r.ok} guardados · ${r.unchanged} sin cambios · ${r.failed} fallidos (${r.total} filas leídas)`)}
                onSave={async m => {
                    await callWorker({
                        action: 'save-postal-code',
                        params: { postal_code: m.postal_code, aemet_zone_name: m.aemet_zone_name, province: m.province, old_postal_code: m.postal_code },
                    });
                    setPostal(prev => {
                        const next = [...prev.filter(p => p.postal_code !== m.postal_code), m];
                        next.sort((a, b) => a.postal_code.localeCompare(b.postal_code));
                        return next;
                    });
                }}
            />

            {postalFailed > 0 && (
                <div className="bg-[var(--warn-tint)] border border-[var(--warn-border)] rounded-2xl px-4 sm:px-5 py-3.5 flex flex-wrap items-center gap-3">
                    <span className="w-9 h-9 rounded-xl bg-surface flex items-center justify-center flex-shrink-0">
                        <span className="material-symbols-outlined text-[var(--warn-ink)]" style={{ fontSize: 20 }}>cloud_off</span>
                    </span>
                    <div className="flex-1 min-w-[200px]">
                        <p className="text-xs font-extrabold text-[var(--warn-ink)]">
                            {postalFailed} de {TOTAL_POSTAL_PAGES} páginas fallaron al descargarse
                        </p>
                        <p className="text-xs text-ink-500">La base de códigos postales puede estar incompleta.</p>
                    </div>
                    <button onClick={() => void loadPostalCodes(true)} disabled={postalProgress.loading}
                        className={`${BTN} px-3.5 py-2 bg-surface border border-line text-ink-700 hover:border-brand/60 hover:text-brand-ink disabled:opacity-60`}>
                        <span className="material-symbols-outlined" style={{ fontSize: 15 }}>refresh</span>Reintentar
                    </button>
                </div>
            )}

            {postalProgress.loading && (
                <div className="bg-surface rounded-2xl border border-line/30 shadow-sm p-5">
                    <div className="flex items-center justify-between mb-2.5">
                        <p className="text-xs font-bold text-ink-700 flex items-center gap-2">
                            <span className="w-4 h-4 border-2 border-brand/30 border-t-brand rounded-full animate-spin inline-block" />
                            Descargando la base de datos completa…
                        </p>
                        <p className="text-xs font-extrabold text-brand-ink">{postalProgress.done}/{TOTAL_POSTAL_PAGES}</p>
                    </div>
                    <div className="h-2 rounded-full bg-surface-2 overflow-hidden">
                        <div className="h-full bg-gradient-to-r from-brand to-brand-500 transition-all duration-300"
                            style={{ width: `${(postalProgress.done / TOTAL_POSTAL_PAGES) * 100}%` }} />
                    </div>
                </div>
            )}

            <Card icon="health_and_safety" title="Cobertura de alertas"
                sub="Alertas activas cuyas zonas AEMET no tienen ningún código postal asignado y errores de la base"
                action={
                    <button onClick={() => goto('mapa')}
                        className={`${BTN} px-3 py-2 bg-surface-3 text-ink-700 hover:bg-surface-2`}>
                        <span className="material-symbols-outlined" style={{ fontSize: 15 }}>map</span>Ver en el mapa
                    </button>
                }>
                {postal.length > 0 && alerts.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
                        <StatChip label="% cubierta" value={coverage.pct} color={coverage.pct === 100 ? ADMIN_HEX.ok : coverage.pct >= 90 ? ADMIN_HEX.warn : ADMIN_HEX.err} />
                        <StatChip label="Sin CP" value={coverage.unmapped.length} color={coverage.unmapped.length > 0 ? ADMIN_HEX.err : ADMIN_HEX.ok} />
                        <StatChip label="CP inválidos" value={coverage.invalid.length} color={coverage.invalid.length > 0 ? ADMIN_HEX.warn : ADMIN_HEX.ok} />
                        <StatChip label="Duplicados" value={coverage.duplicates.length} color={coverage.duplicates.length > 0 ? ADMIN_HEX.warn : ADMIN_HEX.ok} />
                    </div>
                )}

                {alerts.length === 0 || postal.length === 0 ? (
                    <Empty icon={postalProgress.loading ? 'hourglass_empty' : 'fact_check'}
                        title={postalProgress.loading ? 'Cargando la base de códigos postales…' : 'Datos incompletos'}
                        sub={postalProgress.loading
                            ? `Descargando CP ${postalProgress.done}/${TOTAL_POSTAL_PAGES}`
                            : `Faltan ${alerts.length === 0 ? 'las alertas activas' : ''}${alerts.length === 0 && postal.length === 0 ? ' y ' : ''}${postal.length === 0 ? 'los códigos postales' : ''}. Pulsa Recargar en la tabla de abajo.`} />
                ) : coverage.unmapped.length === 0 && coverage.invalid.length === 0 && coverage.duplicates.length === 0 ? (
                    <div className="flex items-center gap-3 p-4 rounded-xl bg-[var(--ok-tint)] border border-[var(--ok-border)]">
                        <span className="w-9 h-9 rounded-lg bg-[var(--ok-tint)] flex items-center justify-center flex-shrink-0">
                            <span className="material-symbols-outlined text-[var(--ok-ink)]" style={{ fontSize: 20 }}>task_alt</span>
                        </span>
                        <div>
                            <p className="text-xs font-extrabold text-[var(--ok-ink)]">Cobertura completa</p>
                            <p className="text-xs text-[var(--ok-ink)]">Las {coverage.total} alertas activas tienen zonas con CP asignados y la base está limpia</p>
                        </div>
                    </div>
                ) : (
                    <div className="space-y-4">
                        {coverage.unmapped.length > 0 && (
                            <div>
                                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--err-ink)] mb-2">
                                    Alertas sin ningún CP que las reciba ({coverage.unmapped.length})
                                </p>
                                <div className="flex flex-col gap-2">
                                    {coverage.unmapped.slice(0, 8).map(({ alert, missing }) => {
                                        const s = sev(alert.severity);
                                        return (
                                            <div key={alert.id} className="flex items-center gap-3 p-3 rounded-xl border border-[var(--err-border)] bg-[var(--err-tint)]">
                                                <span className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: s.bg }}>
                                                    <span className="material-symbols-outlined" style={{ fontSize: 17, color: s.fg }}>{s.icon}</span>
                                                </span>
                                                <div className="min-w-0 flex-1">
                                                    <p className="text-xs font-bold text-ink truncate">{alert.event}</p>
                                                    <p className="text-[11px] text-[var(--err-ink)] truncate">Sin CP: {missing.join(', ')}</p>
                                                </div>
                                                <button onClick={() => setPostalModal({
                                                    cp: '',
                                                    zone: missing[0].charAt(0).toUpperCase() + missing[0].slice(1),
                                                    prov: '', isNew: true,
                                                })}
                                                    className={`${BTN} px-3 py-1.5 bg-surface border border-[var(--err-border)] text-[var(--err-ink)] hover:bg-[var(--err-tint)] flex-shrink-0`}>
                                                    <span className="material-symbols-outlined" style={{ fontSize: 14 }}>add_location</span>Mapear CP
                                                </button>
                                            </div>
                                        );
                                    })}
                                    {coverage.unmapped.length > 8 && (
                                        <p className="text-xs text-ink-500 pl-1">…y {coverage.unmapped.length - 8} alertas más sin cobertura</p>
                                    )}
                                </div>
                            </div>
                        )}
                        {(coverage.invalid.length > 0 || coverage.duplicates.length > 0) && (
                            <div className="grid sm:grid-cols-2 gap-4">
                                {coverage.invalid.length > 0 && (
                                    <div className="p-3.5 rounded-xl bg-[var(--warn-tint)] border border-[var(--warn-border)] min-w-0">
                                        <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--warn-ink)] mb-1.5">CP con formato inválido ({coverage.invalid.length})</p>
                                        <p className="text-xs text-[var(--warn-ink)] font-mono break-all">{coverage.invalid.slice(0, 12).map(p => p.postal_code || '(vacío)').join(' · ')}</p>
                                    </div>
                                )}
                                {coverage.duplicates.length > 0 && (
                                    <div className="p-3.5 rounded-xl bg-[var(--warn-tint)] border border-[var(--warn-border)] min-w-0">
                                        <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--warn-ink)] mb-1.5">CP duplicados ({coverage.duplicates.length})</p>
                                        <p className="text-xs text-[var(--warn-ink)] font-mono break-all">{coverage.duplicates.slice(0, 12).join(' · ')}</p>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                )}
            </Card>

            <Card icon="where_to_vote" title="Zonas AEMET sin ningún CP"
                sub="Inventario proactivo: zonas que AEMET menciona en alertas activas o archivadas pero que no tienen ningún código postal — el problema existe aunque no haya alerta vigente"
                pad={false}
                action={
                    <button onClick={() => void loadZoneGaps(true)} disabled={gapsLoading}
                        className={`${BTN} px-3 py-2 bg-surface-3 text-ink-700 hover:bg-surface-2 disabled:opacity-60`}>
                        <span className="material-symbols-outlined" style={{ fontSize: 15 }}>refresh</span>
                        {gapsLoading ? 'Analizando…' : 'Reanalizar'}
                    </button>
                }>
                {zoneGaps.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-4 pb-0">
                        <StatChip label="Zonas sin CP" value={zoneGaps.length} color={ADMIN_HEX.err} />
                        <StatChip label="Con alertas activas" value={zoneGaps.filter(g => g.active > 0).length}
                            color={zoneGaps.some(g => g.active > 0) ? ADMIN_HEX.warn : ADMIN_HEX.ok} />
                        <StatChip label="Alertas analizadas" value={gapActive.length + gapArchived.length} color={ADMIN_HEX.brand} />
                    </div>
                )}

                {(gapActive.length + gapArchived.length) > 0 && orphanZoneList.length > 0 && (
                    <div className="mx-4 mt-3 p-3 rounded-xl bg-[var(--warn-tint)] border border-[var(--warn-border)]">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--warn-ink)] mb-1">
                            Zonas en la base que AEMET no menciona ({orphanZoneList.length})
                        </p>
                        <p className="text-xs text-[var(--warn-ink)] font-mono break-all">
                            {orphanZoneList.slice(0, 10).join(' · ')}{orphanZoneList.length > 10 ? ' …' : ''}
                        </p>
                        <p className="text-[11px] text-[var(--warn-ink)] mt-1 opacity-80">
                            Informativo: pueden ser zonas válidas sin alertas recientes en el catálogo analizado; revisa si siguen vigentes.
                        </p>
                    </div>
                )}

                {gapsError && (
                    <div className="mx-4 mt-4 bg-[var(--err-tint)] border border-[var(--err-border)] rounded-xl px-4 py-3 flex items-center gap-2">
                        <span className="material-symbols-outlined text-[var(--err-ink)]" style={{ fontSize: 17 }}>error</span>
                        <p className="text-xs text-[var(--err-ink)] flex-1">No se pudo analizar el catálogo de zonas: {gapsError}</p>
                        <button onClick={() => void loadZoneGaps(true)} disabled={gapsLoading}
                            className={`${BTN} px-3 py-1.5 bg-surface border border-line text-ink-700 hover:border-brand/60`}>
                            {gapsLoading ? 'Reintentando…' : 'Reintentar'}
                        </button>
                    </div>
                )}

                {gapsLoading && zoneGaps.length === 0 && !gapsError ? (
                    <div className="p-4"><Loading rows={4} text="Analizando alertas activas y archivadas de AEMET…" /></div>
                ) : postal.length === 0 ? (
                    <div className="p-4">
                        <Empty icon="hourglass_empty" title="Cargando la base de códigos postales…"
                            sub="El inventario de zonas se calculará cuando la base esté descargada" />
                    </div>
                ) : zoneGaps.length === 0 && !gapsError ? (
                    <div className="p-4">
                        <Empty icon="task_alt" title="Sin brechas de cobertura"
                            sub="Todas las zonas AEMET del catálogo analizado tienen al menos un código postal asignado" />
                    </div>
                ) : zoneGaps.length === 0 ? (
                    <div className="p-4">
                        <Empty icon="cloud_off" title="Sin datos para analizar"
                            sub="Pulsa Reanalizar para volver a consultar el catálogo de alertas de AEMET" />
                    </div>
                ) : (
                    <>
                        <div className="p-4 border-b border-line/30">
                            <SearchBox value={gapSearch} onChange={setGapSearch} placeholder="Buscar zona AEMET..." />
                        </div>
                        {zoneGapsFiltered.length === 0 ? (
                            <div className="p-4">
                                <Empty icon="search_off" title="Sin resultados" sub={`Ninguna zona coincide con "${gapSearch}"`} />
                            </div>
                        ) : (
                            <DataTable<ZoneGap>
                                columns={[
                                    {
                                        key: 'zona', label: 'Zona AEMET', sortValue: g => g.zone,
                                        render: g => (
                                            <div className="min-w-0">
                                                <p className="font-bold text-ink truncate max-w-[240px]">{g.zone}</p>
                                                <p className="text-[11px] font-bold text-[var(--err-ink)]">0 códigos postales</p>
                                            </div>
                                        ),
                                    },
                                    {
                                        key: 'activas', label: 'Activas', sortValue: g => g.active,
                                        render: g => g.active > 0 ? (
                                            <span className="inline-flex items-center gap-1 text-[11px] font-extrabold px-2 py-1 rounded-full"
                                                style={{ background: sev(g.severity).bg, color: sev(g.severity).fg }}>
                                                <span className="material-symbols-outlined" style={{ fontSize: 13 }}>{sev(g.severity).icon}</span>
                                                {g.active}
                                            </span>
                                        ) : (
                                            <span className="text-[11px] font-bold bg-surface-2 text-ink-500 px-2 py-1 rounded-full">0</span>
                                        ),
                                    },
                                    {
                                        key: 'vigencia', label: 'Alerta activa', className: 'hidden lg:table-cell',
                                        sortValue: g => g.expires || '',
                                        render: g => g.event ? (
                                            <div className="min-w-0 max-w-[260px]">
                                                <p className="text-xs font-bold text-ink truncate">{g.event}</p>
                                                {g.expires && (
                                                    <p className={`text-[11px] ${expiresSoon(g.expires) ? 'font-bold text-[var(--err-ink)]' : 'text-ink-500'}`}>
                                                        Expira {fmtDT(g.expires)}{expiresSoon(g.expires) ? ' ⚡' : ''}
                                                    </p>
                                                )}
                                            </div>
                                        ) : <span className="text-xs text-ink-500">Sin alertas activas</span>,
                                    },
                                    {
                                        key: 'ultima', label: 'Última actividad', className: 'hidden md:table-cell',
                                        sortValue: g => g.lastSeen || '',
                                        render: g => <span className="text-xs text-ink-500">{fmtD(g.lastSeen)}</span>,
                                    },
                                    {
                                        key: 'acciones', label: 'Acciones', className: 'text-right',
                                        render: g => (
                                            <div className="flex items-center justify-end gap-2">
                                                {g.active > 0 && (
                                                    <button onClick={e => { e.stopPropagation(); openAlertsForZone(g.zone); }}
                                                        title="Ver las alertas activas de esta zona"
                                                        className={`${BTN} px-3 py-1.5 bg-surface border border-line text-ink-700 hover:border-brand/60 hover:text-brand-ink`}>
                                                        <span className="material-symbols-outlined" style={{ fontSize: 14 }}>warning</span>
                                                        <span className="hidden sm:inline">Ver alertas</span>
                                                    </button>
                                                )}
                                                <button onClick={e => { e.stopPropagation(); setPostalModal({ cp: '', zone: g.zone, prov: '', isNew: true }); }}
                                                    title="Dar de alta un CP para esta zona"
                                                    className={`${BTN} px-3 py-1.5 bg-brand text-white hover:brightness-110`}>
                                                    <span className="material-symbols-outlined" style={{ fontSize: 14 }}>add_location</span>
                                                    <span className="hidden sm:inline">Mapear CP</span>
                                                </button>
                                            </div>
                                        ),
                                    },
                                ]}
                                rows={zoneGapsFiltered}
                                rowKey={g => g.key}
                                pageSize={25}
                                emptyIcon="search_off"
                                emptyTitle="Sin resultados"
                                emptySub={`Ninguna zona coincide con "${gapSearch}"`}
                                footer={(shown, total) => `${shown} en esta página · ${total} zona(s) sin CP · catálogo: ${gapActive.length + gapArchived.length} alertas`}
                            />
                        )}
                    </>
                )}
            </Card>

            <Card icon="markunread_mailbox" title="Mapeo Código Postal → Zona AEMET" sub="Determina qué zona meteorológica recibe cada usuario" pad={false}
                action={
                    <div className="flex gap-2">
                        <button onClick={() => loadPostalCodes(true)} disabled={postalProgress.loading}
                            className={`${BTN} px-3 py-2 bg-surface-3 text-ink-700 hover:bg-surface-2`}>
                            <span className="material-symbols-outlined" style={{ fontSize: 15 }}>refresh</span>Recargar
                        </button>
                        <button onClick={() => setPostalModal({ cp: '', zone: '', prov: '', isNew: true })}
                            className={`${BTN} px-3.5 py-2 bg-brand text-white shadow hover:brightness-110`}>
                            <span className="material-symbols-outlined" style={{ fontSize: 15 }}>add</span>Nuevo
                        </button>
                    </div>
                }>
                <div className="p-4 border-b border-line/30">
                    <SearchBox value={postalSearch} onChange={setPostalSearch} placeholder="Buscar código postal, zona o provincia..." />
                </div>

                {postal.length === 0 && !postalProgress.loading ? (
                    <Empty icon="inbox" title="No hay códigos cargados" sub="Pulsa Recargar para descargar la base" />
                ) : postalFiltered.length === 0 ? (
                    <Empty icon="search_off" title="Sin resultados" sub={`No hay códigos que coincidan con "${postalSearch}"`} />
                ) : (
                    <DataTable
                        columns={[
                            {
                                key: 'cp', label: 'Código Postal', sortValue: p => p.postal_code,
                                render: p => <span className="font-mono font-extrabold text-ink">{p.postal_code}</span>,
                            },
                            {
                                key: 'zona', label: 'Zona AEMET', sortValue: p => p.aemet_zone_name,
                                render: p => <span className="text-ink-700">{p.aemet_zone_name}</span>,
                            },
                            {
                                key: 'prov', label: 'Provincia', className: 'hidden sm:table-cell', sortValue: p => p.province || '',
                                render: p => <span className="text-ink-500">{p.province}</span>,
                            },
                            {
                                key: 'acciones', label: 'Acciones', className: 'text-right',
                                render: p => (
                                    <span className="inline-flex gap-1.5 justify-end">
                                        <button onClick={() => setPostalModal({ cp: p.postal_code, zone: p.aemet_zone_name, prov: p.province, isNew: false })}
                                            aria-label={`Editar código postal ${p.postal_code}`}
                                            className={`${BTN} px-2.5 py-1.5 bg-surface-3 hover:bg-surface-2 text-ink-700`}>
                                            <span className="material-symbols-outlined" style={{ fontSize: 14 }}>edit</span>
                                        </button>
                                        <button onClick={() => deletePostal(p.postal_code)}
                                            aria-label={`Eliminar código postal ${p.postal_code}`}
                                            className={`${BTN} px-2.5 py-1.5 bg-[var(--err-tint)] hover:brightness-95 dark:hover:brightness-125 text-[var(--err-ink)]`}>
                                            <span className="material-symbols-outlined" style={{ fontSize: 14 }}>delete</span>
                                        </button>
                                    </span>
                                ),
                            },
                        ]}
                        rows={postalFiltered}
                        rowKey={p => p.postal_code}
                        pageSize={25}
                        footer={(shown, total) => `${shown} en esta página · ${total} de ${postal.length} códigos postales`}
                        emptyIcon="search_off"
                        emptyTitle="Sin resultados"
                        emptySub={`No hay códigos que coincidan con "${postalSearch}"`}
                    />
                )}
            </Card>
        </div>
    );

    const renderMapa = () => (
        <div className="space-y-5">
            {mapError && (
                <div className="bg-[var(--err-tint)] border border-[var(--err-border)] rounded-xl px-4 py-3 flex items-center gap-2">
                    <span className="material-symbols-outlined text-[var(--err-ink)]" style={{ fontSize: 17 }}>error</span>
                    <p className="text-xs text-[var(--err-ink)] flex-1">
                        No se pudieron cargar los datos del mapa (se muestran los últimos datos disponibles): {mapError}
                    </p>
                    <button onClick={() => loadMapData(true)} disabled={mapLoading}
                        className={`${BTN} px-3 py-1.5 bg-surface border border-line text-ink-700 hover:border-brand/60`}>
                        {mapLoading ? 'Reintentando…' : 'Reintentar'}
                    </button>
                </div>
            )}
            <div className="grid grid-cols-3 gap-3">
                <StatChip label="CP con alertas" value={mapPoints.length} color={ADMIN_HEX.brand} />
                <StatChip label="Alertas activas" value={mapAlerts.length} color={ADMIN_HEX.err} />
                <StatChip label="Total CP mapeados" value={postal.length} color={ADMIN_HEX.neutral} />
            </div>
            <AdminMap
                points={mapPoints}
                loading={mapLoading || postalProgress.loading}
                onEditCp={cp => {
                    const p = postal.find(x => x.postal_code === cp);
                    setPostalModal(p
                        ? { cp: p.postal_code, zone: p.aemet_zone_name, prov: p.province, isNew: false }
                        : { cp, zone: '', prov: '', isNew: false });
                }}
                onNewCp={() => setPostalModal({ cp: '', zone: '', prov: '', isNew: true })}
            />
        </div>
    );

    const renderConfig = () => (
        <Card icon="tune" title="Parámetros del Sistema" sub="Configuración del servicio de notificaciones (Cloudflare Worker)"
            action={dirtyFields.size > 0 ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-extrabold bg-[var(--warn-tint)] text-[var(--warn-ink)] border border-[var(--warn-border)]">
                    <span className="material-symbols-outlined" style={{ fontSize: 14 }}>edit_note</span>
                    {dirtyFields.size} cambio{dirtyFields.size > 1 ? 's' : ''} sin guardar
                </span>
            ) : undefined}>
            {cfgLoading ? <Loading rows={4} text="Cargando configuración..." /> : cfgError && Object.keys(cfg).length === 0 ? (
                <div className="bg-[var(--err-tint)] border border-[var(--err-border)] rounded-xl px-4 py-3 flex items-center gap-2">
                    <span className="material-symbols-outlined text-[var(--err-ink)]" style={{ fontSize: 17 }}>error</span>
                    <p className="text-xs text-[var(--err-ink)] flex-1">
                        No se pudo cargar la configuración ({cfgError}). No se muestran valores para no confundirlos con la configuración real.
                    </p>
                    <button onClick={() => loadConfig(true)}
                        className={`${BTN} px-3 py-1.5 bg-surface border border-line text-ink-700 hover:border-brand/60`}>
                        Reintentar
                    </button>
                </div>
            ) : (
                <div className="space-y-7">
                    {cfgError && (
                        <div className="bg-[var(--err-tint)] border border-[var(--err-border)] rounded-xl px-4 py-3 flex items-center gap-2">
                            <span className="material-symbols-outlined text-[var(--err-ink)]" style={{ fontSize: 17 }}>error</span>
                            <p className="text-xs text-[var(--err-ink)] flex-1">
                                No se pudo actualizar la configuración (se muestran los últimos datos cargados): {cfgError}
                            </p>
                        </div>
                    )}
                    <ConfigBlock title="Previsión Diaria" icon="wb_twilight">
                        <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
                            <div className="flex-1">
                                <Field label="Hora de envío (HH:mm)">
                                    <input type="time" value={cfgDraft.dailyTime}
                                        onChange={e => { setCfgDraft(p => ({ ...p, dailyTime: e.target.value })); markDirty('dailyTime'); }}
                                        className={inputCls} />
                                </Field>
                            </div>
                            <button onClick={() => void saveConfigValues([['daily_forecast_time', cfgDraft.dailyTime || '']], 'Hora de la previsión diaria guardada', 'daily', ['dailyTime'])}
                                disabled={savingBlock !== null}
                                className={`${BTN} h-11 px-5 bg-brand text-white shadow hover:brightness-110 disabled:opacity-60`}>
                                {savingBlock === 'daily' ? 'Guardando…' : 'Guardar'}
                            </button>
                        </div>
                        <p className="text-xs text-ink-500 mt-2.5 flex items-center gap-1.5">
                            <span className="inline-block w-2 h-2 rounded-full" style={{ background: cfg.last_daily_sent_id ? ADMIN_HEX.ok : ADMIN_HEX.neutral }} />
                            Último envío: <strong className="text-ink">{cfg.last_daily_sent_id || 'Ninguno'}</strong>
                            {cfg.last_daily_sent_date && <span className="text-ink-500">· registrado {cfg.last_daily_sent_date}</span>}
                        </p>
                    </ConfigBlock>

                    <ConfigBlock title="Resumen Telegram" icon="send">
                        <p className="text-xs text-ink-500 mb-3">Horas (0-23, separadas por coma) y niveles de alerta que se envían al canal.</p>
                        <div className="grid sm:grid-cols-2 gap-4">
                            <Field label="Horas (ej: 9, 17)">
                                <input type="text" value={cfgDraft.tgHours}
                                    onChange={e => { setCfgDraft(p => ({ ...p, tgHours: e.target.value })); markDirty('tgHours'); }}
                                    placeholder="9, 17" className={inputCls} />
                            </Field>
                            <Field label="Niveles de alerta">
                                <div className="flex gap-4 h-11 items-center">
                                    {(['red', 'orange', 'yellow'] as const).map(lvl => (
                                        <label key={lvl} className="flex items-center gap-1.5 text-sm font-semibold capitalize cursor-pointer">
                                            <input type="checkbox" checked={cfgDraft.tgLevels.includes(lvl)}
                                                onChange={() => { markDirty('tgLevels'); setCfgDraft(p => ({
                                                    ...p,
                                                    tgLevels: p.tgLevels.includes(lvl) ? p.tgLevels.filter(x => x !== lvl) : [...p.tgLevels, lvl],
                                                })); }}
                                                className="rounded border-ink-500 text-brand-ink focus:ring-brand h-4 w-4" />
                                            {lvl === 'red' ? 'Rojo' : lvl === 'orange' ? 'Naranja' : 'Amarillo'}
                                        </label>
                                    ))}
                                </div>
                            </Field>
                        </div>
                        <button onClick={() => {
                            const hoursArr = cfgDraft.tgHours.split(',').map(s => parseInt(s.trim(), 10)).filter(n => !isNaN(n));
                            void saveConfigValues([['telegram_summary_hours', JSON.stringify(hoursArr)], ['telegram_summary_levels', JSON.stringify(cfgDraft.tgLevels)]], 'Configuración de Telegram guardada', 'tg', ['tgHours', 'tgLevels']);
                        }} disabled={savingBlock !== null}
                            className={`${BTN} mt-4 h-11 px-5 bg-channel-telegram text-white shadow hover:brightness-110 disabled:opacity-60`}>
                            {savingBlock === 'tg' ? 'Guardando…' : 'Guardar Config. Telegram'}
                        </button>
                    </ConfigBlock>

                    <ConfigBlock title="Autoposting Twitter/X" icon="alternate_email">
                        <p className="text-xs text-ink-500 mb-3">Horas (0-23, separadas por coma) en las que se publica la previsión nacional automáticamente.</p>
                        <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
                            <div className="flex-1">
                                <Field label="Horas de envío (ej: 8, 20)">
                                    <input type="text" value={cfgDraft.twHours}
                                        onChange={e => { setCfgDraft(p => ({ ...p, twHours: e.target.value })); markDirty('twHours'); }}
                                        placeholder="8, 20" className={inputCls} />
                                </Field>
                            </div>
                            <button onClick={() => {
                                const arr = cfgDraft.twHours.split(',').map(s => parseInt(s.trim(), 10)).filter(n => !isNaN(n) && n >= 0 && n <= 23);
                                void saveConfigValues([['twitter_forecast_hours', JSON.stringify(arr)]], 'Configuración de Twitter guardada', 'tw', ['twHours']);
                            }} disabled={savingBlock !== null}
                                className={`${BTN} h-11 px-5 bg-channel-x text-white shadow hover:brightness-110 disabled:opacity-60`}>
                                {savingBlock === 'tw' ? 'Guardando…' : 'Guardar Twitter'}
                            </button>
                        </div>
                    </ConfigBlock>

                    <ConfigBlock title="Frecuencia y Rendimiento AEMET" icon="network_check">
                        <p className="text-xs text-ink-500 mb-3">Ajusta la frecuencia de descarga de alertas para evitar bloqueos por límite de peticiones (429).</p>
                        <div className="grid sm:grid-cols-2 gap-4">
                            <Field label="Intervalo de comprobación (minutos)">
                                <input type="number" min={1} max={60} value={cfgDraft.aemetInterval}
                                    onChange={e => { setCfgDraft(p => ({ ...p, aemetInterval: e.target.value })); markDirty('aemetInterval'); }}
                                    className={inputCls} />
                            </Field>
                            <Field label="Retraso tras error/429 (segundos)">
                                <input type="number" min={1} max={10} value={cfgDraft.aemetRetry}
                                    onChange={e => { setCfgDraft(p => ({ ...p, aemetRetry: e.target.value })); markDirty('aemetRetry'); }}
                                    className={inputCls} />
                            </Field>
                        </div>
                        <button onClick={() => {
                            void saveConfigValues([['aemet_check_interval_minutes', cfgDraft.aemetInterval || '15'], ['aemet_retry_delay_seconds', cfgDraft.aemetRetry || '2']], 'Ajustes de AEMET guardados', 'aemet', ['aemetInterval', 'aemetRetry']);
                        }} disabled={savingBlock !== null}
                            className={`${BTN} mt-4 h-11 px-5 bg-alert-orange text-white shadow hover:brightness-110 disabled:opacity-60`}>
                            {savingBlock === 'aemet' ? 'Guardando…' : 'Guardar Ajustes AEMET'}
                        </button>
                    </ConfigBlock>

                    <ConfigBlock title="Soporte y Contacto" icon="contact_support">
                        <p className="text-xs text-ink-500 mb-3">Destino de los mensajes de los formularios de contacto de la app (pestaña Información y Soporte y modal de reporte).</p>
                        <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
                            <div className="flex-1">
                                <Field label="Email de destino">
                                    <input type="email" value={cfgDraft.supportEmail}
                                        onChange={e => { setCfgDraft(p => ({ ...p, supportEmail: e.target.value })); markDirty('supportEmail'); }}
                                        placeholder="ej: soporte@alertasmeteo.es" className={inputCls} />
                                </Field>
                            </div>
                            <button onClick={() => {
                                const v = (cfgDraft.supportEmail || '').trim();
                                if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { notify('err', 'Introduce un email válido'); return; }
                                void saveConfigValues([['support_email', v]], 'Email de soporte guardado', 'support', ['supportEmail']);
                            }} disabled={savingBlock !== null}
                                className={`${BTN} h-11 px-5 bg-brand text-white shadow hover:brightness-110 disabled:opacity-60`}>
                                {savingBlock === 'support' ? 'Guardando…' : 'Guardar'}
                            </button>
                        </div>
                        <p className="text-xs text-ink-500 mt-2.5">
                            Actual: <strong className="text-ink">{cfg.support_email || 'ochentainueve@gmail.com (por defecto)'}</strong>
                        </p>
                    </ConfigBlock>

                    <ConfigBlock title="Actividad del panel" icon="history">
                        <p className="text-xs text-ink-500 mb-3">Registro de las últimas acciones realizadas en el panel (borrados, cambios de configuración y CP). Se conservan las 100 más recientes.</p>
                        {auditEntries.length === 0 ? (
                            <div className="p-4 rounded-xl bg-canvas border border-line/30 text-center">
                                <p className="text-xs font-bold text-ink-700">Sin actividad registrada</p>
                                <p className="text-xs text-ink-500 mt-0.5">Las acciones que realices a partir de ahora aparecerán aquí</p>
                            </div>
                        ) : (
                            <div className="rounded-xl border border-line/30 overflow-hidden">
                                <div className="max-h-[260px] overflow-y-auto divide-y divide-line/20">
                                    {auditEntries.map((e, i) => (
                                        <div key={`${e.t}-${i}`} className="flex items-start gap-3 px-3.5 py-2.5 hover:bg-canvas transition-colors">
                                            <span className="w-7 h-7 rounded-lg bg-brand/15 flex items-center justify-center flex-shrink-0 mt-0.5">
                                                <span className="material-symbols-outlined text-brand-ink" style={{ fontSize: 14 }}>admin_panel_settings</span>
                                            </span>
                                            <div className="min-w-0 flex-1">
                                                <p className="text-xs font-semibold text-ink break-words">{e.what}</p>
                                                <p className="text-[11px] text-ink-500 mt-0.5">{e.who} · {fmtDT(e.t)} · {rel(e.t)}</p>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                                <div className="flex justify-end px-3.5 py-2.5 border-t border-line/20 bg-canvas">
                                    <button onClick={async () => {
                                        const ok = await askConfirm('Borrar registro de actividad', '¿Borrar todo el registro de actividad del panel? Esta acción no se puede deshacer.', { confirmLabel: 'Borrar' });
                                        if (!ok) return;
                                        void saveRawConfig('admin_audit_log', '[]');
                                        auditRef.current = [];
                                        notify('ok', 'Registro de actividad borrado');
                                    }}
                                        className={`${BTN} px-3 py-1.5 bg-surface border border-line text-[var(--err-ink)] hover:bg-[var(--err-tint)] hover:border-[var(--err-border)]`}>
                                        <span className="material-symbols-outlined" style={{ fontSize: 14 }}>delete_sweep</span>Borrar registro
                                    </button>
                                </div>
                            </div>
                        )}
                    </ConfigBlock>
                </div>
            )}
        </Card>
    );

    const renderTests = () => (
        <div className="space-y-5">
            <div className="bg-[var(--warn-tint)] border border-[var(--warn-border)] rounded-2xl px-4 py-3 flex items-start gap-2.5">
                <span className="material-symbols-outlined text-[var(--warn-ink)]" style={{ fontSize: 18 }}>info</span>
                <p className="text-xs text-[var(--warn-ink)] leading-relaxed">
                    <strong>Atención:</strong> algunos tests envían correos, mensajes de Telegram o notificaciones push reales a los usuarios. Úsalos solo cuando necesites verificar el sistema.
                </p>
            </div>

            <CiStatus />

            {workerError && (
                <div className="bg-[var(--err-tint)] border border-[var(--err-border)] rounded-2xl px-4 py-3 flex items-center gap-2.5">
                    <span className="material-symbols-outlined text-[var(--err-ink)]" style={{ fontSize: 18 }}>error</span>
                    <p className="text-xs text-[var(--err-ink)] flex-1">{workerError}</p>
                    <button onClick={() => void loadWorkerData(true)} disabled={workerLoading}
                        className={`${BTN} px-3 py-1.5 bg-surface border border-line text-ink-700 hover:border-brand/60`}>
                        {workerLoading ? 'Reintentando…' : 'Reintentar'}
                    </button>
                </div>
            )}
            {workerLoading && workerAlerts.length === 0 && workerUsers.length === 0 && (
                <Loading rows={3} text="Cargando alertas y usuarios para los tests..." />
            )}

            <TestSection icon="hub" title="Conectividad y Salud del Sistema" sub="Verificación directa del estado de conexión con cada servicio esencial">
                <TestCard badge="WORKER" badgeClass="bg-emerald-100 text-emerald-800" title="Cloudflare Worker"
                    desc="Prueba el endpoint /health del Worker y verifica que la sesión interna y el proxy de Supabase funcionan."
                    btnClass="bg-emerald-600" label="Verificar Conexión Worker"
                    onClick={() => runTest('worker-conn', '/health')} result={testResult['worker-conn']} />
                <TestCard badge="SUPABASE" badgeClass="bg-teal-100 text-teal-800" title="Base de Datos (Supabase)"
                    desc="Verifica la conexión directa con Postgres, Auth Admin API y la función admin-api."
                    btnClass="bg-teal-600" label="Verificar Conexión BD"
                    onClick={runSupabaseConnTest} result={testResult['supabase-conn']} />
                <TestCard badge="AEMET" badgeClass="bg-blue-100 text-blue-800" title="API OpenData AEMET"
                    desc="Realiza una consulta a la API oficial de AEMET para verificar que la clave API esté vigente y activa."
                    btnClass="bg-blue-600" label="Verificar API AEMET"
                    onClick={runAemetConnTest} result={testResult['aemet-conn']} />
            </TestSection>

            <TestSection icon="cloud_sync" title="Procesamiento de Alertas AEMET" sub="Descarga y procesamiento manual desde la API de AEMET">
                <TestCard badge="AEMET" badgeClass="bg-orange-100 text-orange-700" title="Ejecutar Cron"
                    desc="Descarga y procesa manualmente las alertas activas. Equivale al cron automático."
                    btnClass="bg-alert-orange" label="Ejecutar Proceso"
                    onClick={() => void askThenRun(
                        'Ejecutar el cron descarga y procesa alertas reales: puede enviar notificaciones a los usuarios. ¿Continuar?',
                        () => runTest('cron', '/test-cron'),
                        { title: 'Ejecutar cron', confirmLabel: 'Ejecutar' },
                    )}
                    result={testResult.cron} />
                <TestCard badge="AEMET" badgeClass="bg-orange-100 text-orange-700" title="Generar Mapa"
                    desc="Genera el mapa estático de la Península con las alertas activas en tiempo real."
                    btnClass="bg-alert-orange" label="Ver Mapa"
                    onClick={() => runTest('image', '/test-image', {}, true)} result={testResult.image} isImage />
                <TestCard badge="AEMET" badgeClass="bg-orange-100 text-orange-700" title="Consultar Alerta"
                    desc="Inspecciona los datos completos de una alerta concreta almacenada en base de datos."
                    btnClass="bg-alert-orange" label="Consultar Datos"
                    select={{
                        label: 'Seleccionar Alerta', value: testSel.get('info-id'), onChange: testSel.set('info-id'),
                        options: workerAlerts.map(a => ({ value: a.aemet_id || a.id, label: `[${(a.severity || 'INFO').toUpperCase()}] ${a.event} (${a.area_desc || 'España'})` })),
                    }}
                    onClick={() => {
                        const alertId = testSel.get('info-id', workerAlerts[0]?.aemet_id || workerAlerts[0]?.id || '');
                        if (!alertId) {
                            setTestResult(prev => ({ ...prev, info: { loading: false, ok: false, msg: 'No hay alertas en la base de datos para consultar. Ejecuta primero el Cron de AEMET.' } }));
                            return;
                        }
                        runTest('info', '/test-info', { id: alertId });
                    }}
                    result={testResult.info} />
            </TestSection>

            <TestSection icon="mail" title="Notificaciones por Email" sub="Pruebas de envío de alertas e informes por correo">
                <TestCard badge="EMAIL" badgeClass="bg-sky-100 text-sky-700" title="Enviar Alerta"
                    desc="Simula el envío de una alerta específica por email a un usuario registrado."
                    btnClass="bg-channel-email" label="Enviar Email"
                    select={{
                        label: 'Seleccionar Alerta', value: testSel.get('email-id'), onChange: testSel.set('email-id'),
                        options: workerAlerts.map(a => ({ value: a.aemet_id || a.id, label: `[${(a.severity || 'INFO').toUpperCase()}] ${a.event}` })),
                    }}
                    select2={{
                        label: 'Destinatario', value: testSel.get('email-to'), onChange: testSel.set('email-to'),
                        options: workerUsers.filter(u => u.email).map(u => ({ value: u.email, label: u.email })),
                    }}
                    onClick={async () => {
                        const alertId = testSel.get('email-id', workerAlerts[0]?.aemet_id || workerAlerts[0]?.id || '');
                        const toEmail = testSel.get('email-to', workerUsers.find(u => u.email)?.email || '');
                        if (!alertId || !toEmail) {
                            setTestResult(prev => ({ ...prev, email: { loading: false, ok: false, msg: !alertId ? 'No hay alertas disponibles para enviar' : 'No hay usuarios registrados con email' } }));
                            return;
                        }
                        await askThenRun(`Se enviará una alerta de prueba por email a ${toEmail}. ¿Continuar?`,
                            () => runTest('email', '/test-email', { id: alertId, email: toEmail }));
                    }} result={testResult.email} />
                <TestCard badge="EMAIL" badgeClass="bg-sky-100 text-sky-700" title="Mapa por Email"
                    desc="Genera el mapa de alertas y lo envía por correo al destinatario seleccionado."
                    btnClass="bg-channel-email" label="Enviar Mapa x Email"
                    select={{
                        label: 'Destinatario', value: testSel.get('map-to'), onChange: testSel.set('map-to'),
                        options: workerUsers.filter(u => u.email).map(u => ({ value: u.email, label: u.email })),
                    }}
                    onClick={async () => {
                        const toEmail = testSel.get('map-to', workerUsers.find(u => u.email)?.email || '');
                        if (!toEmail) {
                            setTestResult(prev => ({ ...prev, map: { loading: false, ok: false, msg: 'No hay usuarios registrados con email para recibir el mapa' } }));
                            return;
                        }
                        await askThenRun(`Se enviará el mapa de alertas por email a ${toEmail}. ¿Continuar?`,
                            () => runTest('map', '/test-map', { email: toEmail }));
                    }}
                    result={testResult.map} />
                <TestCard badge="EMAIL" badgeClass="bg-sky-100 text-sky-700" title="Informe Diario"
                    desc="Envía el resumen de actividad diaria del sistema al administrador."
                    btnClass="bg-channel-email" label="Enviar Informe"
                    onClick={() => void askThenRun('Se enviará el informe diario al administrador. ¿Continuar?',
                        () => runTest('summary', '/test-summary'))} result={testResult.summary} />
            </TestSection>

            <TestSection icon="send" title="Telegram y Twitter / X" sub="Pruebas de envío de previsiones y resúmenes">
                <TestCard badge="TELEGRAM" badgeClass="bg-cyan-100 text-cyan-700" title="Previsión Diaria"
                    desc="Fuerza el envío de la previsión meteorológica a todos los suscritos por Telegram."
                    btnClass="bg-cyan-500" label="Forzar Envío"
                    onClick={() => void askThenRun('Se forzará el envío de la previsión diaria a todos los suscriptores de Telegram. ¿Continuar?',
                        () => runTest('tgdaily', '/test-daily-forecast-telegram'))} result={testResult.tgdaily} />
                <TestCard badge="TELEGRAM" badgeClass="bg-cyan-100 text-cyan-700" title="Resumen de Alertas"
                    desc="Fuerza el envío del resumen de alertas activas usando la configuración de horas actual."
                    btnClass="bg-cyan-500" label="Forzar Resumen"
                    onClick={() => void askThenRun('Se enviará el resumen de alertas al canal real de Telegram. ¿Continuar?',
                        () => runTest('tgsum', '/test-telegram-summary'))} result={testResult.tgsum} />
                <TestCard badge="X / TWITTER" badgeClass="bg-slate-200 text-slate-700" title="Publicar en X"
                    desc="Prepara y abre X (Twitter) con la predicción nacional lista para publicar."
                    btnClass="bg-channel-x" label="Preparar Post en X"
                    onClick={runTwitterIntent} result={testResult.twitter} />
            </TestSection>

            <TestSection icon="notifications_active" title="Notificaciones Push" sub="Envío manual de push a dispositivos registrados">
                <TestCard badge="PUSH" badgeClass="bg-violet-100 text-violet-700" title="Push de Alerta"
                    desc="Envía una alerta existente por Push al navegador o móvil de un usuario."
                    btnClass="bg-channel-push" label="Enviar Push"
                    select={{
                        label: 'Usuario Destino', value: testSel.get('push-user'), onChange: testSel.set('push-user'),
                        options: workerUsers.map(u => ({ value: u.id, label: u.email || u.id })),
                    }}
                    select2={{
                        label: 'Seleccionar Alerta', value: testSel.get('push-id'), onChange: testSel.set('push-id'),
                        options: workerAlerts.map(a => ({ value: a.aemet_id || a.id, label: `[${(a.severity || 'INFO').toUpperCase()}] ${a.event}` })),
                    }}
                    onClick={async () => {
                        const targetUser = testSel.get('push-user', workerUsers[0]?.id || '');
                        const alertId = testSel.get('push-id', workerAlerts[0]?.aemet_id || workerAlerts[0]?.id || '');
                        if (!targetUser || !alertId) {
                            setTestResult(prev => ({ ...prev, push: { loading: false, ok: false, msg: !targetUser ? 'No hay usuarios para enviar la notificación push' : 'No hay alertas disponibles' } }));
                            return;
                        }
                        await askThenRun('Se enviará una notificación push de prueba al usuario seleccionado. ¿Continuar?',
                            () => runTest('push', '/test-push-notification', { userId: targetUser, alertId }));
                    }} result={testResult.push} />
            </TestSection>

            <TestSection icon="wb_sunny" title="Predicción Nacional AEMET — Hoy" sub="Texto de predicción nacional obtenido de la API en tiempo real">
                <div className="p-5 text-sm leading-relaxed text-ink-700 whitespace-pre-wrap max-h-[350px] overflow-y-auto font-mono bg-canvas rounded-xl border border-line/30">
                    {nationalPrediction}
                </div>
                <button onClick={() => { setNationalPrediction('Cargando...'); loaded.current.delete('tests'); loadWorkerData(true); }}
                    className={`${BTN} mt-3 h-10 px-4 bg-surface border border-line text-ink-700 hover:bg-surface-3`}>
                    <span className="material-symbols-outlined" style={{ fontSize: 15 }}>refresh</span>Actualizar predicción
                </button>
            </TestSection>
        </div>
    );

    /* ── FICHA DE USUARIO (drawer) ── */
    const renderUserDrawer = () => {
        if (!selUser) return null;
        const u = selUser;
        const zone = postal.find(p => p.postal_code === u.postalCode)?.aemet_zone_name || '';
        // Comparación normalizada (acentos/mayúsculas): normalizeZone + alertZoneKeys
        const zoneKeys = zone ? alertZoneKeys(zone) : [];
        const zoneAlerts = zoneKeys.length > 0
            ? alerts.filter(a => alertZoneKeys(a.area_desc).some(k => zoneKeys.includes(k)))
            : [];
        const target = zoneAlerts[0] || alerts[0] || workerAlerts[0];
        const targetId = target?.aemet_id || target?.id || '';
        const userLogs = logs.filter(l => (l.users?.email || l.recipient || '') === u.email).slice(0, 6);
        const mailRes = testResult[`u-mail-${u.id}`];
        const pushRes = testResult[`u-push-${u.id}`];

        const dataCell = (label: string, value: ReactNode) => (
            <div className="p-3 rounded-xl bg-canvas border border-line/30 min-w-0">
                <p className="text-xs font-bold uppercase tracking-wider text-ink-500">{label}</p>
                <p className="text-xs font-extrabold text-ink mt-1 truncate" title={typeof value === 'string' ? value : undefined}>{value}</p>
            </div>
        );

        return (
            <motion.aside ref={drawerRef} tabIndex={-1} initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }}
                transition={{ type: 'tween', duration: .22, ease: 'easeOut' }}
                className="absolute right-0 top-0 h-full w-full sm:max-w-[440px] bg-surface shadow-2xl flex flex-col outline-none"
                role="dialog" aria-modal="true" aria-label={`Ficha de ${u.email}`}>
                <header className="px-5 py-4 bg-gradient-to-r from-brand to-brand-500 text-white flex items-start gap-3 flex-shrink-0">
                    <div className="w-11 h-11 rounded-full bg-white/20 flex items-center justify-center font-extrabold text-lg flex-shrink-0">
                        {(u.name || u.email || '?').charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                        <p className="font-extrabold leading-tight truncate">{u.name || 'Sin nombre'}</p>
                        <p className="text-xs text-white/75 truncate">{u.email}</p>
                        <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                            <span className={`text-xs font-extrabold px-2 py-0.5 rounded-full ${u.isVerified ? 'bg-green-400/25 text-green-100' : 'bg-white/15 text-white/80'}`}>
                                {u.isVerified ? '✓ Verificado' : 'Sin verificar'}
                            </span>
                            <span className="text-xs font-extrabold px-2 py-0.5 rounded-full bg-white/15 text-white/80 font-mono">
                                {u.postalCode || 'sin CP'}
                            </span>
                        </div>
                    </div>
                    <button onClick={() => setSelUser(null)} aria-label="Cerrar ficha"
                        className="hover:bg-white/20 rounded-lg p-1 transition-colors flex-shrink-0">
                        <span className="material-symbols-outlined" style={{ fontSize: 20 }}>close</span>
                    </button>
                </header>

                <div className="flex-1 overflow-y-auto p-5 space-y-5">
                    <div className="grid grid-cols-2 gap-3">
                        {dataCell('Teléfono', u.phone || '—')}
                        {dataCell('Idioma', (u.language || 'es').toUpperCase())}
                        {dataCell('Alta', fmtD(u.createdAt))}
                        {dataCell('Preferencias', `${u.preferredSeverities.length} niveles · ${u.preferredEventTypes.length} eventos`)}
                    </div>

                    <section>
                        <h4 className="text-[11px] font-bold uppercase tracking-wider text-ink-500 mb-2">Zona AEMET y alertas activas</h4>
                        {!u.postalCode ? (
                            <div className="p-3.5 rounded-xl bg-[var(--warn-tint)] border border-[var(--warn-border)] text-xs text-[var(--warn-ink)]">
                                Este usuario no tiene código postal: no recibe alertas por zona.
                            </div>
                        ) : postal.length === 0 ? (
                            <button onClick={() => void loadPostalCodes()} disabled={postalProgress.loading}
                                className={`${BTN} h-10 px-4 bg-surface border border-line text-brand-ink hover:border-brand/50`}>
                                <span className="material-symbols-outlined" style={{ fontSize: 15 }}>download</span>
                                {postalProgress.loading ? 'Descargando zonas…' : 'Cargar zonas AEMET para ver su zona'}
                            </button>
                        ) : !zone ? (
                            <div className="p-3.5 rounded-xl bg-[var(--err-tint)] border border-[var(--err-border)] text-xs text-[var(--err-ink)]">
                                El CP <strong className="font-mono">{u.postalCode}</strong> no está asignado a ninguna zona: este usuario no recibiría alertas.
                            </div>
                        ) : (
                            <div className="space-y-2">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <span className="material-symbols-outlined text-brand-ink" style={{ fontSize: 15 }}>location_on</span>
                                    <p className="text-xs font-extrabold text-ink">{zone}</p>
                                    <span className="text-[11px] text-ink-500">· {zoneAlerts.length} alerta{zoneAlerts.length === 1 ? '' : 's'} activa{zoneAlerts.length === 1 ? '' : 's'}</span>
                                </div>
                                {zoneAlerts.length === 0 ? (
                                    <p className="p-3 rounded-xl bg-canvas border border-line/30 text-xs text-ink-500">
                                        Su zona está tranquila ahora mismo: no hay alertas activas.
                                    </p>
                                ) : zoneAlerts.slice(0, 4).map(a => {
                                    const s = sev(a.severity);
                                    return (
                                        <div key={a.id} className="flex items-center gap-2.5 p-2.5 rounded-xl border border-line/30 bg-canvas">
                                            <span className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: s.bg }}>
                                                <span className="material-symbols-outlined" style={{ fontSize: 15, color: s.fg }}>{s.icon}</span>
                                            </span>
                                            <div className="min-w-0 flex-1">
                                                <p className="text-xs font-bold text-ink truncate">{a.event}</p>
                                                <p className="text-[11px] text-ink-500">Expira {fmtDT(a.expires)}</p>
                                            </div>
                                            <span className="text-xs font-extrabold px-1.5 py-0.5 rounded-full flex-shrink-0" style={{ background: s.bg, color: s.fg }}>{s.label}</span>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </section>

                    <section>
                        <h4 className="text-[11px] font-bold uppercase tracking-wider text-ink-500 mb-2">Preferencias de notificación</h4>
                        <div className="flex flex-wrap gap-1.5">
                            {u.preferredSeverities.length === 0 && u.preferredEventTypes.length === 0 ? (
                                <p className="text-xs text-ink-500">Sin preferencias guardadas</p>
                            ) : (
                                <>
                                    {u.preferredSeverities.map(sv => {
                                        const s = sev(sv);
                                        return <span key={sv} className="text-[11px] font-extrabold px-2 py-1 rounded-full" style={{ background: s.bg, color: s.fg }}>{s.label}</span>;
                                    })}
                                    {u.preferredEventTypes.map(ev => (
                                        <span key={ev} className="text-[11px] font-bold px-2 py-1 rounded-full bg-surface-2 text-ink-700">{ev}</span>
                                    ))}
                                </>
                            )}
                        </div>
                    </section>

                    <section>
                        <h4 className="text-[11px] font-bold uppercase tracking-wider text-ink-500 mb-2">Últimas notificaciones</h4>
                        {userLogs.length === 0 ? (
                            <p className="p-3 rounded-xl bg-canvas border border-line/30 text-xs text-ink-500">
                                Sin registros visibles. Entra por la pestaña Usuarios para cargar el historial completo.
                            </p>
                        ) : (
                            <div className="flex flex-col gap-1.5">
                                {userLogs.map(l => {
                                    const c = ch(l.type);
                                    return (
                                        <div key={l.id} className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-canvas border border-line/25">
                                            <span className="w-6 h-6 rounded-md flex items-center justify-center flex-shrink-0" style={{ background: c.bg }}>
                                                <span className="material-symbols-outlined" style={{ fontSize: 13, color: c.fg }}>{c.icon}</span>
                                            </span>
                                            <p className="text-xs font-semibold text-ink-700 truncate flex-1">{c.label}{l.alert_id ? ` · ${l.alert_id.slice(0, 18)}` : ''}</p>
                                            <span className="text-[11px] text-ink-500 flex-shrink-0">{rel(l.created_at)}</span>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </section>
                </div>

                <footer className="p-4 border-t border-line/30 flex-shrink-0 space-y-2.5">
                    <div className="grid grid-cols-2 gap-2.5">
                        <button onClick={async () => {
                            if (!targetId) return;
                            await askThenRun(`Se enviará una alerta de prueba por email a ${u.email}. ¿Continuar?`,
                                () => runTest(`u-mail-${u.id}`, '/test-email', { id: targetId, email: u.email }));
                        }} disabled={!targetId || mailRes?.loading}
                        title={targetId ? 'Envía una alerta activa por email a este usuario' : 'No hay alertas activas para probar'}
                        className={`${BTN} h-10 bg-channel-email text-white hover:brightness-110`}>
                            {mailRes?.loading
                                ? <span className="inline-flex items-center gap-1.5"><span className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" />Enviando…</span>
                                : <><span className="material-symbols-outlined" style={{ fontSize: 15 }}>mail</span>Email de prueba</>}
                        </button>
                        <button onClick={async () => {
                            if (!targetId) return;
                            await askThenRun(`Se enviará una notificación push de prueba a ${u.email}. ¿Continuar?`,
                                () => runTest(`u-push-${u.id}`, '/test-push-notification', { userId: u.id, alertId: targetId }));
                        }} disabled={!targetId || pushRes?.loading}
                        title={targetId ? 'Envía una alerta activa por push a este usuario' : 'No hay alertas activas para probar'}
                        className={`${BTN} h-10 bg-channel-push text-white hover:brightness-110`}>
                            {pushRes?.loading
                                ? <span className="inline-flex items-center gap-1.5"><span className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" />Enviando…</span>
                                : <><span className="material-symbols-outlined" style={{ fontSize: 15 }}>notifications_active</span>Push de prueba</>}
                        </button>
                    </div>
                    {mailRes && !mailRes.loading && (
                        <p className={`text-[11px] font-semibold px-3 py-2 rounded-xl border break-words ${mailRes.ok ? 'bg-[var(--ok-tint)] text-[var(--ok-ink)] border-[var(--ok-border)]' : 'bg-[var(--err-tint)] text-[var(--err-ink)] border-[var(--err-border)]'}`}>
                            <span className="font-bold">Email: </span>{mailRes.msg.replace(/\s+/g, ' ').slice(0, 200)}
                        </p>
                    )}
                    {pushRes && !pushRes.loading && (
                        <p className={`text-[11px] font-semibold px-3 py-2 rounded-xl border break-words ${pushRes.ok ? 'bg-[var(--ok-tint)] text-[var(--ok-ink)] border-[var(--ok-border)]' : 'bg-[var(--err-tint)] text-[var(--err-ink)] border-[var(--err-border)]'}`}>
                            <span className="font-bold">Push: </span>{pushRes.msg.replace(/\s+/g, ' ').slice(0, 200)}
                        </p>
                    )}
                    <button onClick={() => handleDeleteUser(u)}
                        className={`${BTN} h-10 w-full bg-[var(--err-tint)] border border-[var(--err-border)] text-[var(--err-ink)] hover:brightness-95 dark:hover:brightness-125`}>
                        <span className="material-symbols-outlined" style={{ fontSize: 15 }}>delete</span>Eliminar usuario
                    </button>
                </footer>
            </motion.aside>
        );
    };

    /* ══════════ NAVEGACIÓN ══════════ */
    const TABS: [Tab, string, string][] = [
        ['panel', 'space_dashboard', 'Panel'],
        ['alertas', 'warning', 'Alertas'],
        ['notificaciones', 'notifications', 'Notificaciones'],
        ['usuarios', 'group', 'Usuarios'],
        ['codigos', 'pin_drop', 'Códigos Postales'],
        ['mapa', 'map', 'Mapa Alertas'],
        ['config', 'tune', 'Configuración'],
        ['tests', 'science', 'Tests'],
    ];

    return (
        <div className="min-h-screen bg-canvas font-['Hanken_Grotesk',sans-serif] text-ink">
            {/* Header */}
            <header className="bg-gradient-to-r from-brand to-brand-500 text-white px-4 sm:px-7 py-3.5 flex justify-between items-center shadow-md sticky top-0 z-30">
                <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center flex-shrink-0 backdrop-blur">
                        <span className="material-symbols-outlined" style={{ fontSize: 22 }}>admin_panel_settings</span>
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-base font-extrabold leading-tight truncate">Panel de Administración</h1>
                        <p className="text-xs text-white/70 leading-tight">MeteoAlerta España · <span className="font-mono"><MadridClock /></span></p>
                    </div>
                </div>
                {renderGlobalSearch(false)}
                <div className="flex items-center gap-2 flex-shrink-0">
                    <button onClick={() => setGOpen(p => !p)} aria-label="Buscar en el panel" title="Buscar"
                        className="md:hidden flex items-center bg-white/15 hover:bg-white/25 px-2.5 py-2 rounded-xl transition-all">
                        <span className="material-symbols-outlined" style={{ fontSize: 17 }}>{gOpen ? 'close' : 'search'}</span>
                    </button>
                    <button onClick={toggleDarkMode}
                        aria-label={darkMode ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
                        title={darkMode ? 'Modo claro' : 'Modo oscuro'}
                        className="flex items-center bg-white/15 hover:bg-white/25 px-2.5 py-2 rounded-xl transition-all">
                        <span className="material-symbols-outlined" style={{ fontSize: 17 }}>{darkMode ? 'light_mode' : 'dark_mode'}</span>
                    </button>
                    {downServices.length > 0 && (
                        <button onClick={() => goto('panel')} title={`${downServices.length} servicios caídos: ${downServices.map(s => s.label).join(', ')}`}
                            className="flex items-center gap-1.5 bg-red-500/90 hover:bg-red-500 px-2.5 py-2 rounded-xl text-xs font-extrabold transition-all">
                            <span className="material-symbols-outlined animate-pulse" style={{ fontSize: 16 }}>error</span>
                            <span className="hidden sm:inline">{downServices.length} caído{downServices.length > 1 ? 's' : ''}</span>
                        </button>
                    )}
                    <button onClick={refreshCurrent} title="Actualizar datos de la pestaña actual"
                        className="flex items-center gap-1.5 bg-white/15 hover:bg-white/25 px-3 py-2 rounded-xl text-xs font-bold transition-all">
                        <span className="material-symbols-outlined" style={{ fontSize: 16 }}>refresh</span><span className="hidden sm:inline">Actualizar</span>
                    </button>
                    <button onClick={() => setAutoRefresh(p => !p)}
                        title={autoRefresh
                            ? `Auto-activado${lastRefresh ? ` · última recarga ${lastRefresh.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}` : ''} — pulsa para desactivar`
                            : 'Auto-refresco desactivado — pulsa para activarlo cada 2 min'}
                        className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all ${autoRefresh
                            ? 'bg-white/25 hover:bg-white/35 text-white'
                            : 'bg-white/10 hover:bg-white/20 text-white/70'}`}>
                        <span className={`w-2 h-2 rounded-full flex-shrink-0 ${autoRefresh ? 'bg-green-300 animate-pulse' : 'bg-white/40'}`} />
                        <span className="hidden sm:inline">Auto</span>
                    </button>
                    <button onClick={() => setManualOpen(true)} title="Manual del administrador (cómo usar el panel)"
                        className="flex items-center gap-1.5 bg-white/15 hover:bg-white/25 px-3 py-2 rounded-xl text-xs font-bold transition-all">
                        <span className="material-symbols-outlined" style={{ fontSize: 16 }}>menu_book</span><span className="hidden sm:inline">Manual</span>
                    </button>
                    <button onClick={() => logout()}
                        className="flex items-center gap-1.5 bg-white/10 hover:bg-white/25 text-white/90 px-3 py-2 rounded-xl text-xs font-bold transition-all">
                        <span className="material-symbols-outlined" style={{ fontSize: 16 }}>logout</span><span className="hidden sm:inline">Salir</span>
                    </button>
                </div>
            </header>

            {/* Buscador global (versión móvil) */}
            {gOpen && renderGlobalSearch(true)}

            {/* Cierre del buscador global */}
            {gOpen && (
                <div className="fixed inset-0 z-10" onMouseDown={() => setGOpen(false)} aria-hidden="true" />
            )}

            {/* Tabs */}
            <div className="sticky top-[68px] z-20 bg-canvas/95 backdrop-blur border-b border-line/30">
                <div className="max-w-7xl mx-auto px-3 sm:px-7">
                    <div className="flex gap-1.5 py-2.5 overflow-x-auto" role="tablist" aria-label="Secciones del panel">
                        {TABS.map(([id, icon, label]) => (
                            <button key={id} onClick={() => goto(id)} role="tab"
                                id={`tab-${id}`} aria-controls="admin-tabpanel" aria-selected={tab === id}
                                className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex-shrink-0 ${tab === id
                                    ? 'bg-brand text-white shadow-md shadow-brand/25'
                                    : 'text-ink-500 hover:bg-surface hover:text-brand-ink border border-transparent hover:border-line/40'}`}>
                                <span className="material-symbols-outlined" style={{ fontSize: 17 }}>{icon}</span>
                                <span>{label}</span>
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {/* Toast */}
            <AnimatePresence>
                {toast && (
                    <motion.div initial={{ opacity: 0, y: -14, scale: .96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -14, scale: .96 }}
                        className="fixed top-20 right-4 z-50 max-w-[320px]">
                        <div className={`flex items-start gap-2.5 px-4 py-3 rounded-2xl shadow-xl border text-xs font-bold ${toast.type === 'ok'
                            ? 'bg-[var(--ok-tint)] border-[var(--ok-border)] text-[var(--ok-ink)]'
                            : toast.type === 'warn'
                                ? 'bg-[var(--warn-tint)] border-[var(--warn-border)] text-[var(--warn-ink)]'
                                : 'bg-[var(--err-tint)] border-[var(--err-border)] text-[var(--err-ink)]'}`}>
                            <span className="material-symbols-outlined" style={{ fontSize: 17 }}>
                                {toast.type === 'ok' ? 'check_circle' : toast.type === 'warn' ? 'warning' : 'error'}
                            </span>
                            <span>{toast.msg}</span>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Diálogo de confirmación (sustituye a window.confirm) */}
            <ConfirmDialog request={confirmReq} />

            {/* Contenido */}
            <main className="max-w-7xl mx-auto p-4 sm:p-7">
                <AnimatePresence mode="wait">
                    <motion.div key={tab} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: .2 }} role="tabpanel" id="admin-tabpanel" aria-labelledby={`tab-${tab}`}>
                        {tab === 'panel' && renderPanel()}
                        {tab === 'alertas' && renderAlertas()}
                        {tab === 'notificaciones' && renderLogs()}
                        {tab === 'usuarios' && renderUsuarios()}
                        {tab === 'codigos' && renderCodigos()}
                        {tab === 'mapa' && renderMapa()}
                        {tab === 'config' && renderConfig()}
                        {tab === 'tests' && renderTests()}
                    </motion.div>
                </AnimatePresence>

                <div className="text-center mt-8">
                    <Link to="/" className="text-sm text-brand-ink font-bold hover:underline">← Volver a la app</Link>
                </div>
            </main>

            {/* Modal código postal */}
            <AnimatePresence>
                {postalModal && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
                        onClick={e => { if (e.target === e.currentTarget) setPostalModal(null); }}>
                        <motion.div ref={postalModalRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="postal-modal-title"
                            initial={{ scale: .94, y: 14 }} animate={{ scale: 1, y: 0 }} exit={{ scale: .94, y: 14 }}
                            className="w-full max-w-md bg-surface rounded-3xl shadow-2xl overflow-hidden outline-none">
                            <div className="px-6 py-5 bg-gradient-to-r from-brand to-brand-500 text-white flex items-center justify-between">
                                <div className="flex items-center gap-2.5">
                                    <span className="material-symbols-outlined" style={{ fontSize: 22 }}>{postalModal.isNew ? 'add_circle' : 'edit'}</span>
                                    <h3 id="postal-modal-title" className="font-extrabold">{postalModal.isNew ? 'Nuevo código postal' : `Editar ${postalModal.cp}`}</h3>
                                </div>
                                <button onClick={() => setPostalModal(null)} aria-label="Cerrar" className="hover:bg-white/20 rounded-lg p-1 transition-colors">
                                    <span className="material-symbols-outlined" style={{ fontSize: 20 }}>close</span>
                                </button>
                            </div>
                            <div className="p-6 flex flex-col gap-4">
                                <Field label="Código postal">
                                    <input type="text" maxLength={5} value={postalModal.cp} onChange={e => setPostalModal(m => m && { ...m, cp: e.target.value })}
                                        placeholder="Ej: 28001" className={`${inputCls} font-mono`} />
                                </Field>
                                <Field label="Zona AEMET">
                                    {useManualZone ? (
                                        <div className="flex gap-2">
                                            <input type="text" list="aemet-zones" value={postalModal.zone} autoFocus
                                                onChange={e => setPostalModal(m => m && { ...m, zone: e.target.value })}
                                                placeholder="Ej: Costa de A Mariña" className={`${inputCls} flex-1`} />
                                            <button type="button"
                                                onClick={() => setPostalModal(m => m && ({
                                                    ...m,
                                                    customZone: false,
                                                    zone: m.zone && uniqueZones.includes(m.zone) ? m.zone : '',
                                                }))}
                                                title="Volver al desplegable de zonas"
                                                className="h-11 px-3 rounded-xl border border-line bg-canvas text-ink-700 hover:border-brand/60 hover:text-brand-ink transition-all flex-shrink-0">
                                                <span className="material-symbols-outlined" style={{ fontSize: 18 }}>list</span>
                                            </button>
                                        </div>
                                    ) : (
                                        <select value={postalModal.zone}
                                            onChange={e => {
                                                if (e.target.value === '__custom__') {
                                                    setPostalModal(m => m && { ...m, customZone: true });
                                                } else {
                                                    setPostalModal(m => m && { ...m, zone: e.target.value });
                                                }
                                            }}
                                            className={`${inputCls} cursor-pointer`}>
                                            <option value="" disabled>Selecciona una zona AEMET…</option>
                                            {uniqueZones.map(z => <option key={z} value={z}>{z}</option>)}
                                            <option value="__custom__">✎ Escribir una zona que no aparece…</option>
                                        </select>
                                    )}
                                    <datalist id="aemet-zones">{uniqueZones.map(z => <option key={z} value={z} />)}</datalist>
                                    {uniqueZones.length > 0 && (
                                        <p className="text-[11px] text-ink-500 mt-1">{uniqueZones.length} zonas disponibles en la base{postalModal.zone && !useManualZone ? ` · seleccionada: ${postalModal.zone}` : ''}</p>
                                    )}
                                </Field>
                                <Field label="Provincia">
                                    <input type="text" list="aemet-prov" value={postalModal.prov}
                                        onChange={e => setPostalModal(m => m && { ...m, prov: e.target.value })}
                                        placeholder="Ej: Madrid" className={inputCls} />
                                    <datalist id="aemet-prov">{uniqueProvinces.map(z => <option key={z} value={z} />)}</datalist>
                                </Field>
                                <div className="flex gap-3 pt-1">
                                    <button onClick={() => setPostalModal(null)}
                                        className={`${BTN} flex-1 h-11 bg-surface-3 text-ink-700 hover:bg-surface-2`}>Cancelar</button>
                                    <button onClick={savePostal} disabled={postalSaving}
                                        className={`${BTN} flex-1 h-11 bg-gradient-to-r from-brand to-brand-500 text-white shadow hover:brightness-110`}>
                                        {postalSaving ? 'Guardando...' : 'Guardar'}
                                    </button>
                                </div>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Modal preview de destinatarios (A1) */}
            <AnimatePresence>
                {previewAlert && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
                        onClick={e => { if (e.target === e.currentTarget) setPreviewAlert(null); }}>
                        <motion.div ref={previewRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="preview-modal-title"
                            initial={{ scale: .94, y: 14 }} animate={{ scale: 1, y: 0 }} exit={{ scale: .94, y: 14 }}
                            className="w-full max-w-2xl max-h-[85vh] overflow-y-auto bg-surface rounded-3xl shadow-2xl outline-none">
                            <div className="px-5 py-4 bg-gradient-to-r from-brand to-brand-500 text-white flex items-start justify-between gap-3 sticky top-0 z-10">
                                <div className="min-w-0">
                                    <h3 id="preview-modal-title" className="font-extrabold leading-tight truncate">Destinatarios de la alerta</h3>
                                    <p className="text-xs text-white/75 truncate">{previewAlert.event} · {previewAlert.area_desc || 'España'}</p>
                                </div>
                                <button onClick={() => setPreviewAlert(null)} aria-label="Cerrar" className="hover:bg-white/20 rounded-lg p-1 transition-colors flex-shrink-0">
                                    <span className="material-symbols-outlined" style={{ fontSize: 20 }}>close</span>
                                </button>
                            </div>
                            <div className="p-5">
                                <RecipientPreview
                                    alert={previewAlert}
                                    postal={postal}
                                    users={users}
                                    loadingPostal={postalProgress.loading}
                                    onMapCp={zone => {
                                        setPreviewAlert(null);
                                        setPostalModal({ cp: '', zone, prov: '', isNew: true });
                                    }}
                                />
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Ficha de usuario (drawer) */}
            <AnimatePresence>
                {selUser && (
                    <div className="fixed inset-0 z-40">
                        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            className="absolute inset-0 bg-black/45" onMouseDown={() => setSelUser(null)} aria-hidden="true" />
                        {renderUserDrawer()}
                    </div>
                )}
            </AnimatePresence>

            {/* Manual del administrador (MANUAL_ADMIN.md) */}
            <AnimatePresence>
                {manualOpen && <AdminManual onClose={closeManual} />}
            </AnimatePresence>
        </div>
    );
};
