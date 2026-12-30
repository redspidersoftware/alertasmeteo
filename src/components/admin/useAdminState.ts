import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import type { FormEvent } from 'react';
import { supabase } from '../../lib/supabase';
import type { MapPoint } from '../AdminMap';
import type { BarPoint } from '../AdminWidgets';
import { useDarkMode } from '../../hooks/useDarkMode';
import { useModalFocus } from '../../hooks/useModalFocus';
import type { ConfirmRequest } from './ConfirmDialog';
import { SERVICE_HEX } from '../../theme/admin';
import type { AdminUser, AdminStats, WorkerUser, WeatherAlert, NotifLog, PostalMapping, WStats, LStats, AuditEntry, ServiceHealth, CoverageInfo, Tab } from './types';
import { TOKEN_KEY, ADMIN_USER_KEY, ADMIN_TS_KEY, ADMIN_WARNED_KEY, GAPS_SNAPSHOT_KEY, TOTAL_POSTAL_PAGES } from './types';
import { parseV, parseHours, parseLevels, parseAudit, dayKey, weekStart, normalizeZone, alertZoneKeys, extractFnError, gapZones, newGapKeys, orphanZones, errMsg } from './helpers';
import { formatClockTime, madridDateKey } from '../../utils/date';
import { CI_CACHE_KEY } from './CiStatus';
import { useTestSelects } from './useTestSelects';

/** Estado y lógica del panel de administración (extraído de AdminPage). */
export function useAdminState() {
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
        tgHours: '', tgLevels: ['red', 'orange'] as string[],
        aemetInterval: '15', aemetRetry: '2',
        dailyTime: '', supportEmail: '',
    });

    // C2 · selects controlados de la pestaña Tests
    const testSel = useTestSelects();

    // C2 · rellena el borrador de configuración a partir de los valores cargados
    const syncCfgDraft = (c: Record<string, string>) => setCfgDraft({
        tgHours: parseHours(c.telegram_summary_hours ?? '', [9, 17]).join(', '),
        tgLevels: parseLevels(c.telegram_summary_levels ?? ''),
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

    // `goto` se define más abajo y cambia en cada render; los efectos lo leen
    // a través de una ref estable para no invalidar sus dependencias.
    const gotoRef = useRef<(t: Tab, force?: boolean) => void>(() => {});

    useEffect(() => {
        if (token) { loaded.current.clear(); gotoRef.current('panel', true); }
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
            gotoRef.current(tab, true);
            setLastRefresh(new Date());
        };
        const iv = window.setInterval(refresh, 2 * 60 * 1000);
        const onVis = () => { if (!document.hidden) refresh(); };
        document.addEventListener('visibilitychange', onVis);
        return () => { window.clearInterval(iv); document.removeEventListener('visibilitychange', onVis); };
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
                const reason = failed[0]?.reason;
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
        } catch (err) { setUsersError(errMsg(err, 'Error cargando usuarios')); }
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
        } catch (err) { notify('err', errMsg(err, 'Error al eliminar')); }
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
            const msg = errMsg(err, 'Error cargando alertas');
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
            const msg = errMsg(err, 'Error cargando notificaciones');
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
            const msg = errMsg(err, 'Error cargando el inventario de zonas sin CP');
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
        } catch (err) { notify('err', errMsg(err, 'Error al guardar')); }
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
        } catch (err) { notify('err', errMsg(err, 'Error al eliminar')); }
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
            const msg = errMsg(err, 'Error cargando el mapa');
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
            const msg = errMsg(err, 'Error cargando configuración');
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
            notify('err', `No se pudo guardar "${key}": ${errMsg(err, 'error de conexión')}`);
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
                    await callWorker({ action: 'save-config', key: k, value: prev[k] ?? '' });
                    setCfg(p => ({ ...p, [k]: prev[k] ?? '' }));
                } catch { /* sin red no hay rollback: se avisa abajo */ }
            }
            const saved = written.length > 0 ? ` Se revirtieron ${written.length} cambio${written.length > 1 ? 's' : ''}.` : '';
            notify('err', `${errMsg(err, 'Error al guardar')}.${saved}`);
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
            const firstAlert = fAlerts[0];
            if (firstAlert) {
                const firstAlertId = firstAlert.aemet_id || firstAlert.id;
                testSel.ensure('info-id', firstAlertId);
                testSel.ensure('email-id', firstAlertId);
                testSel.ensure('push-id', firstAlertId);
            }
            if (fUsers.length > 0) {
                const firstUserWithEmail = fUsers.find(u => u.email)?.email || '';
                const firstUserId = fUsers[0]?.id;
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
            setWorkerError(errMsg(err, 'Error cargando los datos de tests'));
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
            setTestResult(prev => ({ ...prev, [id]: { loading: false, ok: false, msg: errMsg(err, 'Error') } }));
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
                    msg: `Fallo de conexión con Supabase: ${errMsg(err, 'Error desconocido')}`,
                },
            }));
        }
    };

    /* La comprobación de AEMET pasa por el Worker (clave del servidor):
       la clave ya no vive en el bundle del navegador (deuda técnica cerrada). */
    const runAemetConnTest = async () => {
        setTestResult(prev => ({ ...prev, 'aemet-conn': { loading: true, msg: 'Consultando API OpenData de AEMET (desde el Worker)...' } }));
        try {
            const data = await callWorker({ action: 'run-test', path: '/test-national-prediction' });
            const inner = data?.data as { success?: boolean; text?: string; message?: string } | undefined;
            const text = (inner && typeof inner.text === 'string' && inner.text) || (typeof data?.text === 'string' ? data.text : '');
            const failed = !data?.success || (inner && inner.success === false) || !text;
            if (failed) {
                const detail = (inner && inner.message) || data?.text || `Respuesta inesperada (HTTP ${data?.status ?? 's/d'})`;
                setTestResult(prev => ({
                    ...prev,
                    'aemet-conn': { loading: false, ok: false, msg: `AEMET no respondió correctamente:\n\n${detail}` },
                }));
                return;
            }
            setTestResult(prev => ({
                ...prev,
                'aemet-conn': {
                    loading: false,
                    ok: true,
                    msg: `Conexión con AEMET OK (vía Worker, clave en el servidor)\n\n• Clave API: válida\n• Predicción nacional descargada: ${text.length} caracteres`,
                },
            }));
        } catch (err) {
            setTestResult(prev => ({
                ...prev,
                'aemet-conn': {
                    loading: false,
                    ok: false,
                    msg: `Error al conectar con AEMET: ${errMsg(err, 'Error de red')}`,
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
        setCfg({}); setCfgDraft({ tgHours: '', tgLevels: ['red', 'orange'], aemetInterval: '15', aemetRetry: '2', dailyTime: '', supportEmail: '' });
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
        } catch (err) { setLoginError(errMsg(err, 'Error de autenticación')); }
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
        const madridHM = formatClockTime(now);
        const madridDate = madridDateKey(now);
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
            hint: `horas: ${parseHours(cfg.telegram_summary_hours ?? '', [9, 17]).map(h => `${h}h`).join(' · ')}`,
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
        return starts.map((_, i) => ({ label: labels[i] ?? '', value: counts[i] ?? 0 }));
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
                const form = { ...wForm, area: a.area_desc ? (a.area_desc.split(';')[0] ?? '').trim() : '', active: 'true' };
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

    return {
        token,
        setToken,
        username,
        setUsername,
        password,
        setPassword,
        loginLoading,
        setLoginLoading,
        loginError,
        setLoginError,
        darkMode,
        toggleDarkMode,
        tab,
        setTab,
        loaded,
        inFlight,
        LOADED_TTL,
        LOADED_TTL_POSTAL,
        isFresh,
        markLoaded,
        beginLoad,
        endLoad,
        toast,
        setToast,
        panelLoading,
        setPanelLoading,
        panelError,
        setPanelError,
        users,
        setUsers,
        stats,
        setStats,
        usersLoading,
        setUsersLoading,
        usersError,
        setUsersError,
        search,
        setSearch,
        alerts,
        setAlerts,
        wStats,
        setWStats,
        alertsLoading,
        setAlertsLoading,
        weatherError,
        setWeatherError,
        wForm,
        setWForm,
        openAlert,
        setOpenAlert,
        alertQuery,
        setAlertQuery,
        alertLimit,
        setAlertLimit,
        logs,
        setLogs,
        lStats,
        setLStats,
        logsLoading,
        setLogsLoading,
        logsError,
        setLogsError,
        lForm,
        setLForm,
        mapAlerts,
        setMapAlerts,
        mapLoading,
        setMapLoading,
        mapError,
        setMapError,
        gapActive,
        setGapActive,
        gapArchived,
        setGapArchived,
        gapsLoading,
        setGapsLoading,
        gapsError,
        setGapsError,
        gapSearch,
        setGapSearch,
        postal,
        setPostal,
        postalProgress,
        setPostalProgress,
        postalFailed,
        setPostalFailed,
        postalSearch,
        setPostalSearch,
        postalModal,
        setPostalModal,
        postalSaving,
        setPostalSaving,
        cfg,
        setCfg,
        cfgLoading,
        setCfgLoading,
        cfgError,
        setCfgError,
        dirtyFields,
        setDirtyFields,
        savingBlock,
        setSavingBlock,
        dirtyRef,
        markDirty,
        clearDirty,
        testResult,
        setTestResult,
        workerLoading,
        setWorkerLoading,
        workerError,
        setWorkerError,
        workerAlerts,
        setWorkerAlerts,
        workerUsers,
        setWorkerUsers,
        nationalPrediction,
        setNationalPrediction,
        logs30,
        setLogs30,
        selUser,
        setSelUser,
        userFilter,
        setUserFilter,
        userProv,
        setUserProv,
        gSearch,
        setGSearch,
        gOpen,
        setGOpen,
        autoRefresh,
        setAutoRefresh,
        lastRefresh,
        setLastRefresh,
        previewAlert,
        setPreviewAlert,
        cfgDraft,
        setCfgDraft,
        testSel,
        syncCfgDraft,
        confirmReq,
        setConfirmReq,
        askConfirm,
        postalModalRef,
        previewRef,
        drawerRef,
        closePostalModal,
        closePreview,
        closeDrawer,
        manualOpen,
        setManualOpen,
        closeManual,
        askThenRun,
        notify,
        invoke,
        callApi,
        callWorker,
        alertsCache,
        fetchActiveAlerts,
        loadPanel,
        loadUsers,
        handleDeleteUser,
        loadWeather,
        loadLogs,
        loadPostalCodes,
        loadZoneGaps,
        openAlertsForZone,
        savePostal,
        deletePostal,
        loadMapData,
        mapPoints,
        uniqueZones,
        uniqueProvinces,
        postalFiltered,
        loadConfig,
        saveRawConfig,
        auditRef,
        auditChain,
        logAudit,
        saveConfigValues,
        loadWorkerData,
        runTest,
        runSupabaseConnTest,
        runAemetConnTest,
        logout,
        goto,
        refreshCurrent,
        handleLogin,
        filteredUsers,
        provinceOptions,
        services,
        downServices,
        coverage,
        zoneGaps,
        zoneGapsFiltered,
        orphanZoneList,
        notifDaily,
        userWeekly,
        logs30Stats,
        auditEntries,
        computeGResults,
        gResults,
        useManualZone,
    };
}
