import { BTN, Loading } from '../AdminUi';
import { TestSection, TestCard } from '../TestUi';
import { CiStatus } from '../CiStatus';
import { useAdmin } from '../AdminContext';

export const TestsTab = () => {
    const { loaded, testResult, setTestResult, workerLoading, workerError, workerAlerts, workerUsers, nationalPrediction, setNationalPrediction, testSel, askThenRun, loadWorkerData, runTest, runSupabaseConnTest, runAemetConnTest } = useAdmin();
    return (
            <div className="space-y-5">
                <div className="bg-[var(--warn-tint)] border border-[var(--warn-border)] rounded-2xl px-4 py-3 flex items-start gap-2.5">
                    <span className="material-symbols-outlined text-[var(--warn-ink)]" style={{ fontSize: 18 }} aria-hidden="true">info</span>
                    <p className="text-xs text-[var(--warn-ink)] leading-relaxed">
                        <strong>Atención:</strong> algunos tests envían correos, mensajes de Telegram o notificaciones push reales a los usuarios. Úsalos solo cuando necesites verificar el sistema.
                    </p>
                </div>

                <CiStatus />

                {workerError && (
                    <div role="alert" className="bg-[var(--err-tint)] border border-[var(--err-border)] rounded-2xl px-4 py-3 flex items-center gap-2.5">
                        <span className="material-symbols-outlined text-[var(--err-ink)]" style={{ fontSize: 18 }} aria-hidden="true">error</span>
                        <p className="text-xs text-[var(--err-ink)] flex-1">{workerError}</p>
                        <button type="button" onClick={() => void loadWorkerData(true)} disabled={workerLoading} aria-busy={workerLoading}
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
                        btnClass="bg-emerald-700" label="Verificar Conexión Worker"
                        onClick={() => runTest('worker-conn', '/health')} result={testResult['worker-conn']} />
                    <TestCard badge="SUPABASE" badgeClass="bg-teal-100 text-teal-800" title="Base de Datos (Supabase)"
                        desc="Verifica la conexión directa con Postgres, Auth Admin API y la función admin-api."
                        btnClass="bg-teal-700" label="Verificar Conexión BD"
                        onClick={runSupabaseConnTest} result={testResult['supabase-conn']} />
                    <TestCard badge="AEMET" badgeClass="bg-blue-100 text-blue-800" title="API OpenData AEMET"
                        desc="Realiza una consulta a la API oficial de AEMET para verificar que la clave API esté vigente y activa."
                        btnClass="bg-blue-600" label="Verificar API AEMET"
                        onClick={runAemetConnTest} result={testResult['aemet-conn']} />
                </TestSection>

                <TestSection icon="cloud_sync" title="Procesamiento de Alertas AEMET" sub="Descarga y procesamiento manual desde la API de AEMET">
                    <TestCard badge="AEMET" badgeClass="bg-orange-100 text-orange-700" title="Ejecutar Cron"
                        desc="Descarga y procesa manualmente las alertas activas. Equivale al cron automático."
                        btnClass="bg-[#c2410c]" label="Ejecutar Proceso"
                        onClick={() => void askThenRun(
                            'Ejecutar el cron descarga y procesa alertas reales: puede enviar notificaciones a los usuarios. ¿Continuar?',
                            () => runTest('cron', '/test-cron'),
                            { title: 'Ejecutar cron', confirmLabel: 'Ejecutar' },
                        )}
                        result={testResult.cron} />
                    <TestCard badge="AEMET" badgeClass="bg-orange-100 text-orange-700" title="Generar Mapa"
                        desc="Genera el mapa estático de la Península con las alertas activas en tiempo real."
                        btnClass="bg-[#c2410c]" label="Ver Mapa"
                        onClick={() => runTest('image', '/test-image', {}, true)} result={testResult.image} isImage />
                    <TestCard badge="AEMET" badgeClass="bg-orange-100 text-orange-700" title="Consultar Alerta"
                        desc="Inspecciona los datos completos de una alerta concreta almacenada en base de datos."
                        btnClass="bg-[#c2410c]" label="Consultar Datos"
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

                <TestSection icon="send" title="Telegram" sub="Pruebas de envío de previsiones y resúmenes">
                    <TestCard badge="TELEGRAM" badgeClass="bg-cyan-100 text-cyan-700" title="Previsión Diaria"
                        desc="Fuerza el envío de la previsión meteorológica a todos los suscritos por Telegram."
                        btnClass="bg-cyan-700" label="Forzar Envío"
                        onClick={() => void askThenRun('Se forzará el envío de la previsión diaria a todos los suscriptores de Telegram. ¿Continuar?',
                            () => runTest('tgdaily', '/test-daily-forecast-telegram'))} result={testResult.tgdaily} />
                    <TestCard badge="TELEGRAM" badgeClass="bg-cyan-100 text-cyan-700" title="Resumen de Alertas"
                        desc="Fuerza el envío del resumen de alertas activas usando la configuración de horas actual."
                        btnClass="bg-cyan-700" label="Forzar Resumen"
                        onClick={() => void askThenRun('Se enviará el resumen de alertas al canal real de Telegram. ¿Continuar?',
                            () => runTest('tgsum', '/test-telegram-summary'))} result={testResult.tgsum} />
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
                    <button type="button" onClick={() => { setNationalPrediction('Cargando...'); loaded.current.delete('tests'); loadWorkerData(true); }} aria-busy={workerLoading}
                        className={`${BTN} mt-3 h-10 px-4 bg-surface border border-line text-ink-700 hover:bg-surface-3`}>
                        <span className="material-symbols-outlined" style={{ fontSize: 15 }} aria-hidden="true">refresh</span>Actualizar predicción
                    </button>
                </TestSection>
            </div>
        );
};
