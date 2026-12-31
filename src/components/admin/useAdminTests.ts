import { useState } from 'react';
import { errMsg } from './helpers';
import type { AdminUser, WeatherAlert, WorkerUser } from './types';
import type { AdminLoaders } from './useAdminLoaders';
import type { useTestSelects } from './useTestSelects';

export type TestResultMap = Record<string, { loading: boolean; ok?: boolean; msg: string }>;

export interface TestsDeps {
    callWorker: (body: Record<string, unknown>) => Promise<Record<string, unknown>>;
    callApi: (body: Record<string, unknown>) => Promise<Record<string, unknown>>;
    fetchActiveAlerts: (force?: boolean) => Promise<{ alerts?: WeatherAlert[]; stats?: unknown }>;
    alerts: WeatherAlert[];
    users: AdminUser[];
    testSel: ReturnType<typeof useTestSelects>;
    loaders: Pick<AdminLoaders, 'isFresh' | 'markLoaded' | 'beginLoad' | 'endLoad'>;
}

/** Dominio «Tests» del panel: datos del Worker, ejecución de pruebas y diagnóstico de conexión. */
export function useAdminTests({ callWorker, callApi, fetchActiveAlerts, alerts, users, testSel, loaders }: TestsDeps) {
    const { isFresh, markLoaded, beginLoad, endLoad } = loaders;

    const [testResult, setTestResult] = useState<TestResultMap>({});
    const [workerLoading, setWorkerLoading] = useState(false);
    const [workerError, setWorkerError] = useState<string | null>(null);
    const [workerAlerts, setWorkerAlerts] = useState<WeatherAlert[]>([]);
    const [workerUsers, setWorkerUsers] = useState<WorkerUser[]>([]);
    const [nationalPrediction, setNationalPrediction] = useState<string>('Cargando...');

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
                    const recentAlerts = Array.isArray(recent.alerts) ? recent.alerts as WeatherAlert[] : [];
                    if (recentAlerts.length) fAlerts = recentAlerts;
                } catch { /* ignore */ }
            }
            setWorkerAlerts(fAlerts);

            let fUsers: WorkerUser[] = [];
            if (usersRes.status === 'fulfilled' && Array.isArray(usersRes.value.users) && usersRes.value.users.length > 0) {
                fUsers = usersRes.value.users as WorkerUser[];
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
                ? (() => {
                    const predData = predRes.value.data as { text?: string } | undefined;
                    return predData?.text || (typeof predRes.value.text === 'string' ? predRes.value.text : '') || 'Sin datos';
                })()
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
            const innerData = data.data as Record<string, unknown> | undefined;
            const isInnerError = innerData && typeof innerData === 'object' && (
                innerData.success === false ||
                innerData.ok === false ||
                Boolean(innerData.error)
            );
            const isSuccess = Boolean(data.success && !isInnerError && (!data.status || Number(data.status) < 400));

            const innerStr = (k: string) => (typeof innerData?.[k] === 'string' ? innerData[k] as string : '');
            const imgUrl = showImage && (
                innerStr('url') ||
                innerStr('imageUrl') ||
                innerStr('image_url') ||
                innerStr('mapUrl') ||
                (typeof data.text === 'string' && (data.text.startsWith('http') || data.text.startsWith('data:image/')) && data.text.trim())
            );

            if (imgUrl) {
                setTestResult(prev => ({ ...prev, [id]: { loading: false, ok: true, msg: imgUrl } }));
            } else {
                const pretty = innerData ? JSON.stringify(innerData, null, 2) : (typeof data.text === 'string' && data.text ? data.text : (isSuccess ? 'OK' : 'Error en la respuesta'));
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
            const stats = (data.stats || {}) as { verified?: number };
            const verified = stats.verified ?? 0;
            setTestResult(prev => ({
                ...prev,
                'supabase-conn': {
                    loading: false,
                    ok: true,
                    msg: `Conexión con Supabase OK (${elapsed} ms)\n\n✅ Base de datos (Postgres): Accesible\n✅ Auth Admin API: Accesible\n✅ Total usuarios: ${userCount}\n✅ Verificados: ${verified}`,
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
                const detail = (inner && inner.message) || (typeof data?.text === 'string' ? data.text : '') || `Respuesta inesperada (HTTP ${String(data?.status ?? 's/d')})`;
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
                    msg: `Conexión con AEMET OK (vía Worker, clave en el servidor)\n\n✅ Clave API: válida\n✅ Predicción nacional descargada: ${text.length} caracteres`,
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

    /** Limpia el estado de tests al cerrar sesión. */
    const resetTests = () => {
        setTestResult({});
        setWorkerAlerts([]);
        setWorkerUsers([]);
        setNationalPrediction('Cargando...');
        setWorkerError(null);
        setWorkerLoading(false);
    };

    return {
        testResult, setTestResult,
        workerLoading, setWorkerLoading, workerError, setWorkerError,
        workerAlerts, setWorkerAlerts, workerUsers, setWorkerUsers,
        nationalPrediction, setNationalPrediction,
        loadWorkerData, runTest, runSupabaseConnTest, runAemetConnTest,
        resetTests,
    };
}
