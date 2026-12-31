/* ── Página "Panel de control" (getDashboardHtml) ─────────────────────────────────────────────────────────
   Extraído de src/index.ts (archivo único de ~5.400 líneas) para poder
   leerlo y hacer diff de forma cómoda. HTML estático: sin dependencias
   del resto del Worker. Ver ROADMAP «Sacar el HTML a módulos». ── */
import { DASHBOARD_STYLES } from './dashboardStyles';
import { DASHBOARD_SCRIPT } from './dashboardScript';
import { PAGE_DATE_JS } from './clientDate';

export function getDashboardHtml(): string {
    return `
<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Panel de Control - Alertas Meteo</title>
    <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;600&display=swap" rel="stylesheet">
    ${DASHBOARD_STYLES}
</head>
<body>
    <div class="container">
        <header>
            <h1>Alertas Meteo Control</h1>
            <div style="margin-top: 10px; display:flex; gap:8px; flex-wrap:wrap; justify-content:center;">
                <a href="/logs" style="display: inline-block; padding: 6px 12px; background: var(--primary); color: white; border-radius: 6px; text-decoration: none; font-size: 0.9rem; font-weight: 600; margin-bottom: 5px;">📊 Ver Registro de Notificaciones</a>
                <a href="/alerts" style="display: inline-block; padding: 6px 12px; background: #dc6b19; color: white; border-radius: 6px; text-decoration: none; font-size: 0.9rem; font-weight: 600; margin-bottom: 5px;">🌩️ Ver Alertas en BD</a>
                <a href="/users" style="display: inline-block; padding: 6px 12px; background: #10b981; color: white; border-radius: 6px; text-decoration: none; font-size: 0.9rem; font-weight: 600; margin-bottom: 5px;">👥 Gestión de Usuarios</a>
                <a href="/postal-codes" style="display: inline-block; padding: 6px 12px; background: #8b5cf6; color: white; border-radius: 6px; text-decoration: none; font-size: 0.9rem; font-weight: 600; margin-bottom: 5px;">📍 Códigos Postales</a>
            </div>
            <div id="server-clock" style="margin-top: 10px; font-weight: 600; color: var(--text-muted); font-size: 1.1rem; display: flex; align-items: center; justify-content: center; gap: 8px;">
                <span>Hora Servidor (Spain):</span>
                <span id="clock-time" style="color: var(--primary); font-family: monospace; background: #e2e8f0; padding: 4px 12px; border-radius: 8px; font-size: 1.2rem;">--:--:--</span>
            </div>
        </header>

        <nav class="tabs-nav">
            <button class="tab-btn active" onclick="switchTab('tab-config', event)">Configuracion</button>
            <button class="tab-btn" onclick="switchTab('tab-tests', event)">Tests</button>
        </nav>

        <!-- TAB: CONFIGURACION -->
        <div id="tab-config" class="tab-content active">
            <div class="card" style="border-top: 4px solid var(--primary);">
                <h2>Parametros del Sistema</h2>
                <div style="display: flex; gap: 20px; align-items: flex-end; flex-wrap: wrap;">
                    <div class="input-group" style="margin-bottom: 0; min-width: 200px; flex: 1;">
                        <label>Hora de envio Prevision Diaria (HH:mm)</label>
                        <input type="time" id="config-daily-time">
                    </div>
                    <button style="flex: 1; min-width: 150px;" onclick="saveConfig('daily_forecast_time', 'config-daily-time', this)">Guardar Cambios</button>
                </div>
                <div id="last-sent-status" style="margin-top: 15px; font-size: 0.85rem; color: var(--text-muted); display: flex; align-items: center; gap: 8px;">
                    <span style="display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: #94a3b8;" id="status-dot"></span>
                    Último envío: <span id="last-sent-val" style="font-weight: 600; color: var(--text);">Cargando...</span>
                </div>
                <div class="result" id="config-result" style="margin-top: 15px;"></div>

                <h2 style="margin-top: 30px; border-top: 1px solid #e2e8f0; padding-top: 20px;">Resumen Telegram</h2>
                <p style="font-size: 0.85rem; color: var(--text-muted); margin-bottom: 15px;">Configura las horas (0-23, separadas por coma) y los niveles de alerta a enviar.</p>
                
                <div class="input-group">
                    <label>Horas (ej: 9, 17)</label>
                    <input type="text" id="config-tg-hours" placeholder="9, 17">
                </div>
                
                <div class="input-group" style="margin-bottom: 15px;">
                    <label>Niveles de Alerta</label>
                    <div style="display: flex; gap: 15px; margin-top: 5px;">
                        <label><input type="checkbox" id="lvl-red" value="red"> Rojo</label>
                        <label><input type="checkbox" id="lvl-orange" value="orange"> Naranja</label>
                        <label><input type="checkbox" id="lvl-yellow" value="yellow"> Amarillo</label>
                    </div>
                </div>
                
                <button onclick="saveTelegramConfig(this)">Guardar Config. Telegram</button>
                <div class="result" id="tg-config-result" style="margin-top: 15px;"></div>

                <h2 style="margin-top: 30px; border-top: 1px solid #e2e8f0; padding-top: 20px;">Frecuencia y Rendimiento AEMET</h2>
                <p style="font-size: 0.85rem; color: var(--text-muted); margin-bottom: 15px;">Ajusta la frecuencia con la que el sistema descarga alertas de AEMET para evitar bloqueos por límite de peticiones (429).</p>
                
                <div style="display: flex; gap: 20px; flex-wrap: wrap; margin-bottom: 15px;">
                    <div class="input-group" style="margin-bottom: 0; min-width: 220px; flex: 1;">
                        <label>Intervalo de comprobación (minutos)</label>
                        <input type="number" id="config-aemet-interval" min="1" max="60" placeholder="15">
                    </div>
                    <div class="input-group" style="margin-bottom: 0; min-width: 220px; flex: 1;">
                        <label>Retraso tras error/429 (segundos)</label>
                        <input type="number" id="config-aemet-retry" min="1" max="10" placeholder="2">
                    </div>
                </div>
                
                <button onclick="saveAemetPerformanceConfig(this)">Guardar Ajustes AEMET</button>
                <div class="result" id="aemet-config-result" style="margin-top: 15px;"></div>
            </div>
        </div>

        <!-- TAB: TESTS -->

            <!-- SECTION: DATOS AEMET -->
            <div class="test-section">
                <div class="test-section-header">
                    <span class="test-section-icon">🌩️</span>
                    <div>
                        <div class="test-section-title">Procesamiento de Alertas AEMET</div>
                        <div class="test-section-sub">Descarga y procesamiento manual de alertas desde la API de AEMET</div>
                    </div>
                </div>
                <div class="test-cards-row">
                    <!-- AEMET CRON -->
                    <div class="test-card">
                        <div class="test-card-header">
                            <span class="test-badge badge-aemet">AEMET</span>
                            <span class="test-card-title">Ejecutar Cron</span>
                        </div>
                        <p class="test-card-desc">Descarga y procesa manualmente las alertas activas desde la API de AEMET. Equivale al cron automático.</p>
                        <button class="test-btn btn-aemet" onclick="runTest('/test-cron', this)">▶ Ejecutar Proceso</button>
                        <div class="result"></div>
                    </div>

                    <!-- GENERAR IMAGEN -->
                    <div class="test-card">
                        <div class="test-card-header">
                            <span class="test-badge badge-aemet">AEMET</span>
                            <span class="test-card-title">Generar Mapa</span>
                        </div>
                        <p class="test-card-desc">Genera el mapa estático de la Península con las alertas activas en tiempo real.</p>
                        <button class="test-btn btn-aemet" onclick="runTest('/test-image', this, {}, true)">🗺️ Ver Mapa</button>
                        <div class="result" style="text-align: center; padding: 0; background: none; border: none;"></div>
                    </div>

                    <!-- INFO DE ALERTA -->
                    <div class="test-card">
                        <div class="test-card-header">
                            <span class="test-badge badge-aemet">AEMET</span>
                            <span class="test-card-title">Consultar Alerta</span>
                        </div>
                        <p class="test-card-desc">Inspecciona los datos completos de una alerta concreta almacenada en base de datos.</p>
                        <div class="input-group" style="margin-bottom: 14px;">
                            <label>Seleccionar Alerta</label>
                            <select id="info-id"><option value="">Cargando alertas...</option></select>
                        </div>
                        <button class="test-btn btn-aemet" onclick="runTest('/test-info', this, {id: 'info-id'}, true)">🔍 Consultar Datos</button>
                        <div class="result" style="white-space: pre-wrap; font-family: monospace; font-size: 0.75rem; max-height: 200px; overflow-y: auto;"></div>
                    </div>
                </div>
            </div>

            <!-- SECTION: NOTIFICACIONES EMAIL -->
            <div class="test-section">
                <div class="test-section-header">
                    <span class="test-section-icon">📧</span>
                    <div>
                        <div class="test-section-title">Notificaciones por Email</div>
                        <div class="test-section-sub">Pruebas de envío de alertas e informes por correo electrónico</div>
                    </div>
                </div>
                <div class="test-cards-row">
                    <!-- TEST EMAIL -->
                    <div class="test-card">
                        <div class="test-card-header">
                            <span class="test-badge badge-email">EMAIL</span>
                            <span class="test-card-title">Enviar Alerta</span>
                        </div>
                        <p class="test-card-desc">Simula el envío de una alerta específica por email a un usuario registrado.</p>
                        <div class="input-group" style="margin-bottom: 10px;">
                            <label>Seleccionar Alerta</label>
                            <select id="email-id"><option value="">Cargando alertas...</option></select>
                        </div>
                        <div class="input-group" style="margin-bottom: 14px;">
                            <label>Destinatario</label>
                            <select id="email-to"><option value="">Cargando usuarios...</option></select>
                        </div>
                        <button class="test-btn btn-email" onclick="runTest('/test-email', this, {id: 'email-id', email: 'email-to'})">📤 Enviar Email</button>
                        <div class="result"></div>
                    </div>

                    <!-- MAPA POR EMAIL -->
                    <div class="test-card">
                        <div class="test-card-header">
                            <span class="test-badge badge-email">EMAIL</span>
                            <span class="test-card-title">Mapa por Email</span>
                        </div>
                        <p class="test-card-desc">Genera el mapa de alertas y lo envía por correo electrónico al destinatario seleccionado.</p>
                        <div class="input-group" style="margin-bottom: 14px;">
                            <label>Destinatario</label>
                            <select id="map-to"><option value="">Cargando usuarios...</option></select>
                        </div>
                        <button class="test-btn btn-email" onclick="runTest('/test-map', this, {email: 'map-to'})">🗺️ Enviar Mapa x Email</button>
                        <div class="result"></div>
                    </div>

                    <!-- INFORME DIARIO -->
                    <div class="test-card">
                        <div class="test-card-header">
                            <span class="test-badge badge-email">EMAIL</span>
                            <span class="test-card-title">Informe Diario</span>
                        </div>
                        <p class="test-card-desc">Envía el resumen de actividad diaria del sistema al administrador.</p>
                        <button class="test-btn btn-email" onclick="runTest('/test-summary', this)">📋 Enviar Informe</button>
                        <div class="result"></div>
                    </div>
                </div>
            </div>

            <!-- SECTION: NOTIFICACIONES TELEGRAM -->
            <div class="test-section">
                <div class="test-section-header">
                    <span class="test-section-icon">✈️</span>
                    <div>
                        <div class="test-section-title">Notificaciones por Telegram</div>
                        <div class="test-section-sub">Pruebas de envío de previsiones y resúmenes por el bot de Telegram</div>
                    </div>
                </div>
                <div class="test-cards-row">
                    <!-- FORZAR PREVISION TELEGRAM -->
                    <div class="test-card">
                        <div class="test-card-header">
                            <span class="test-badge badge-tg">TELEGRAM</span>
                            <span class="test-card-title">Previsión Diaria</span>
                        </div>
                        <p class="test-card-desc">Fuerza el envío de la previsión meteorológica a todos los usuarios suscritos vía Telegram.</p>
                        <button class="test-btn btn-tg" onclick="runTest('/test-daily-forecast-telegram', this)">📅 Forzar Envío</button>
                        <div class="result"></div>
                    </div>

                    <!-- TEST RESUMEN TELEGRAM -->
                    <div class="test-card">
                        <div class="test-card-header">
                            <span class="test-badge badge-tg">TELEGRAM</span>
                            <span class="test-card-title">Resumen de Alertas</span>
                        </div>
                        <p class="test-card-desc">Fuerza el envío del resumen de alertas activas a Telegram usando la configuración de horas actual.</p>
                        <button class="test-btn btn-tg" onclick="runTest('/test-telegram-summary', this)">⚡ Forzar Resumen</button>
                        <div class="result"></div>
                    </div>
                </div>
            </div>

            <!-- SECTION: NOTIFICACIONES PUSH -->
            <div class="test-section">
                <div class="test-section-header">
                    <span class="test-section-icon">🔔</span>
                    <div>
                        <div class="test-section-title">Notificaciones Push</div>
                        <div class="test-section-sub">Envío manual de notificaciones web push a dispositivos registrados</div>
                    </div>
                </div>
                <div class="test-cards-row">
                    <div class="test-card">
                        <div class="test-card-header">
                            <span class="test-badge badge-aemet">PUSH</span>
                            <span class="test-card-title">Push de Alerta</span>
                        </div>
                        <p class="test-card-desc">Envía una alerta existente por Push al navegador o móvil de un usuario registrado.</p>
                        <div class="input-group" style="margin-bottom: 10px;">
                            <label>Usuario Destino</label>
                            <select id="push-user"><option value="">Cargando usuarios...</option></select>
                        </div>
                        <div class="input-group" style="margin-bottom: 14px;">
                            <label>Seleccionar Alerta</label>
                            <select id="push-id"><option value="">Cargando alertas...</option></select>
                        </div>
                        <button class="test-btn btn-tg" onclick="runTest('/test-push-notification', this, {userId: 'push-user', alertId: 'push-id'})">🔔 Enviar Push</button>
                        <div class="result"></div>
                    </div>
                </div>
            </div>

            <!-- SECTION: PREDICCION NACIONAL -->
            <div class="test-section">
                <div class="test-section-header">
                    <span class="test-section-icon">🇪🇸</span>
                    <div>
                        <div class="test-section-title">Predicción Nacional AEMET — Hoy</div>
                        <div class="test-section-sub">Texto de predicción nacional obtenido de la API de AEMET en tiempo real</div>
                    </div>
                </div>
                <div id="national-prediction-content" style="background: var(--card-bg); border: 1px solid var(--border); border-radius: 12px; padding: 20px; white-space: pre-wrap; font-size: 0.9rem; line-height: 1.7; color: var(--text-muted); font-family: 'Inter', sans-serif; max-height: 350px; overflow-y: auto;">Cargando...</div>
            </div>
        </div>

        <div class="footer-actions">
            <button class="logout-btn" onclick="location.href='/logout'">Cerrar Sesion</button>
        </div>
    </div>

    <script>${PAGE_DATE_JS}
${DASHBOARD_SCRIPT}
    </script>
</body>
    `;
}
