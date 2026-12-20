/* ── Página "Panel de control" (getDashboardHtml) ─────────────────────────────────────────────────────────
   Extraído de src/index.ts (archivo único de ~5.400 líneas) para poder
   leerlo y hacer diff de forma cómoda. HTML estático: sin dependencias
   del resto del Worker. Ver ROADMAP «Sacar el HTML a módulos». ── */
export function getDashboardHtml(): string {
    return `
<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Panel de Control - Alertas Meteo</title>
    <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;600&display=swap" rel="stylesheet">
    <style>
        :root {
            --primary: #3b82f6;
            --primary-light: rgba(59, 130, 246, 0.2);
            --secondary: #60a5fa;
            --bg: #0f172a;
            --card: #1e293b;
            --text: #f8fafc;
            --text-muted: #94a3b8;
            --border: rgba(255, 255, 255, 0.1);
            --accent: #f59e0b;
        }
        body {
            font-family: 'Outfit', sans-serif;
            background: var(--bg);
            color: var(--text);
            margin: 0;
            padding: 0;
            display: flex;
            justify-content: center;
            min-height: 100vh;
        }
        .container {
            max-width: 900px;
            width: 100%;
            padding: 40px 20px;
        }
        header {
            text-align: center;
            margin-bottom: 40px;
        }
        h1 {
            font-weight: 600;
            font-size: 2rem;
            margin: 0;
            background: linear-gradient(135deg, var(--primary), var(--secondary));
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
        }
        
        /* Tabs Styling */
        .tabs-nav {
            display: flex;
            gap: 10px;
            background: var(--card);
            padding: 6px;
            border-radius: 12px;
            box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05);
            margin-bottom: 30px;
            border: 1px solid var(--border);
        }
        .tab-btn {
            flex: 1;
            padding: 12px;
            border: none;
            background: transparent;
            color: var(--text-muted);
            font-weight: 600;
            cursor: pointer;
            border-radius: 8px;
            transition: all 0.2s;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 8px;
        }
        .tab-btn:hover {
            color: var(--primary);
            background: var(--primary-light);
        }
        .tab-btn.active {
            color: white;
            background: var(--primary);
            box-shadow: 0 4px 12px rgba(37, 99, 235, 0.2);
        }

        .tab-content {
            display: none;
            animation: fadeIn 0.3s ease-in-out;
        }
        .tab-content.active {
            display: block;
        }

        @keyframes fadeIn {
            from { opacity: 0; transform: translateY(10px); }
            to { opacity: 1; transform: translateY(0); }
        }

        .grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
            gap: 20px;
        }

        /* Test Dashboard Styles */
        .test-section {
            margin-bottom: 28px;
            background: var(--card);
            border: 1px solid var(--border);
            border-radius: 18px;
            overflow: hidden;
        }
        .test-section-header {
            display: flex;
            align-items: center;
            gap: 14px;
            padding: 18px 22px;
            background: rgba(255,255,255,0.03);
            border-bottom: 1px solid var(--border);
        }
        .test-section-icon {
            font-size: 1.6rem;
            line-height: 1;
        }
        .test-section-title {
            font-size: 1rem;
            font-weight: 700;
            color: var(--text);
        }
        .test-section-sub {
            font-size: 0.78rem;
            color: var(--text-muted);
            margin-top: 2px;
        }
        .test-cards-row {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
            gap: 0;
        }
        .test-card {
            padding: 20px 22px;
            border-right: 1px solid var(--border);
        }
        .test-card:last-child { border-right: none; }
        .test-card-header {
            display: flex;
            align-items: center;
            gap: 10px;
            margin-bottom: 10px;
        }
        .test-card-title {
            font-size: 0.95rem;
            font-weight: 700;
            color: var(--text);
        }
        .test-card-desc {
            font-size: 0.82rem;
            color: var(--text-muted);
            line-height: 1.5;
            margin-bottom: 16px;
        }
        .test-badge {
            font-size: 0.65rem;
            font-weight: 800;
            padding: 3px 8px;
            border-radius: 5px;
            letter-spacing: 0.06em;
            text-transform: uppercase;
            flex-shrink: 0;
        }
        .badge-aemet { background: rgba(251,146,60,.15); color: #fb923c; border: 1px solid rgba(251,146,60,.3); }
        .badge-email { background: rgba(56,189,248,.15); color: #38bdf8; border: 1px solid rgba(56,189,248,.3); }
        .badge-tg   { background: rgba(34,211,238,.15); color: #22d3ee; border: 1px solid rgba(34,211,238,.3); }
        .badge-x    { background: rgba(148,163,184,.15); color: #94a3b8; border: 1px solid rgba(148,163,184,.3); }
        .test-btn {
            width: 100%;
            padding: 10px 14px;
            border: none;
            border-radius: 9px;
            font-size: 0.85rem;
            font-weight: 700;
            cursor: pointer;
            margin-bottom: 14px;
            transition: opacity 0.2s, transform 0.1s;
        }
        .test-btn:hover { opacity: 0.85; transform: translateY(-1px); }
        .test-btn:active { transform: scale(0.97); }
        .test-btn:disabled { opacity: 0.5; cursor: not-allowed; }
        .btn-aemet { background: linear-gradient(135deg, #f97316, #fb923c); color: #fff; }
        .btn-email { background: linear-gradient(135deg, #0ea5e9, #38bdf8); color: #fff; }
        .btn-tg    { background: linear-gradient(135deg, #06b6d4, #22d3ee); color: #fff; }
        .btn-x     { background: linear-gradient(135deg, #475569, #64748b); color: #fff; }
        .card {
            background: var(--card);
            padding: 24px;
            border-radius: 16px;
            box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);
            border: 1px solid var(--border);
            transition: transform 0.2s, box-shadow 0.2s;
        }
        .card:hover {
            transform: translateY(-2px);
            box-shadow: 0 10px 15px -3px rgba(0,0,0,0.1);
        }
        .card h2 {
            margin-top: 0;
            font-size: 1.1rem;
            font-weight: 600;
            display: flex;
            align-items: center;
            gap: 10px;
            margin-bottom: 20px;
        }
        .input-group {
            margin-bottom: 15px;
        }
        label {
            display: block;
            margin-bottom: 6px;
            font-size: 0.85rem;
            font-weight: 500;
            color: var(--text-muted);
        }
        input, select {
            width: 100%;
            padding: 10px 14px;
            border: 1px solid var(--border);
            border-radius: 10px;
            box-sizing: border-box;
            font-family: inherit;
            font-size: 0.95rem;
            background: #0f172a;
            color: var(--text);
            transition: border-color 0.2s;
        }
        input:focus, select:focus {
            outline: none;
            border-color: var(--primary);
        }
        button {
            width: 100%;
            padding: 12px;
            background: var(--primary);
            color: white;
            border: none;
            border-radius: 10px;
            font-weight: 600;
            font-size: 0.95rem;
            cursor: pointer;
            transition: all 0.2s;
        }
        button:hover {
            filter: brightness(1.1);
            transform: scale(0.99);
        }
        button:disabled {
            background: #cbd5e1;
            cursor: not-allowed;
            transform: none;
        }
        .result {
            margin-top: 15px;
            padding: 12px;
            border-radius: 10px;
            font-size: 0.85rem;
            display: none;
            border: 1px solid transparent;
        }
        .success { background: #dcfce7; color: #166534; border-color: #bbf7d0; display: block; }
        .error { background: #fee2e2; color: #991b1b; border-color: #fecaca; display: block; }
        .loading { color: var(--text-muted); background: #0f172a; display: block; }

        table {
            width: 100%;
            border-collapse: separate;
            border-spacing: 0;
            margin-top: 10px;
        }
        th {
            padding: 12px;
            text-align: left;
            border-bottom: 2px solid var(--border);
            font-size: 0.85rem;
            color: var(--text-muted);
            text-transform: uppercase;
            letter-spacing: 0.05em;
        }
        td {
            padding: 16px 12px;
            border-bottom: 1px solid var(--border);
            font-size: 0.95rem;
        }
        
        .badge {
            padding: 4px 10px;
            border-radius: 20px;
            font-size: 0.75rem;
            font-weight: 700;
        }
        .badge-success { background: #dcfce7; color: #166534; }
        .badge-error { background: #fee2e2; color: #991b1b; }

        .footer-actions {
            margin-top: 40px;
            display: flex;
            justify-content: center;
            gap: 12px;
            align-items: center;
        }
        .logout-btn:hover {
            background: #fee2e2;
            color: #b91c1c;
        }

        /* Toggle Switch Styling */
        .switch {
            position: relative;
            display: inline-block;
            width: 44px;
            height: 24px;
        }
        .switch input {
            opacity: 0;
            width: 0;
            height: 0;
        }
        .slider {
            position: absolute;
            cursor: pointer;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            background-color: #cbd5e1;
            transition: .4s;
            border-radius: 24px;
        }
        .slider:before {
            position: absolute;
            content: "";
            height: 18px;
            width: 18px;
            left: 3px;
            bottom: 3px;
            background-color: white;
            transition: .4s;
            border-radius: 50%;
        }
        input:checked + .slider {
            background-color: var(--primary);
        }
        input:checked + .slider:before {
            transform: translateX(20px);
        }
        input:disabled + .slider {
            opacity: 0.5;
        }
    </style>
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

                <h2 style="margin-top: 30px; border-top: 1px solid #e2e8f0; padding-top: 20px;">Autoposting Twitter/X</h2>
                <p style="font-size: 0.85rem; color: var(--text-muted); margin-bottom: 15px;">Configura las horas (0-23, separadas por coma) en las que publicar la previsión nacional automáticamente.</p>
                
                <div class="input-group">
                    <label>Horas de envío (ej: 8, 20)</label>
                    <input type="text" id="config-twitter-hours" placeholder="8, 20">
                </div>
                
                <button onclick="saveTwitterConfig(this)">Guardar Config. Twitter</button>
                <div class="result" id="twitter-config-result" style="margin-top: 15px;"></div>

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

                    <!-- TWITTER -->
                    <div class="test-card">
                        <div class="test-card-header">
                            <span class="test-badge badge-x">X / TWITTER</span>
                            <span class="test-card-title">Publicar en X</span>
                        </div>
                        <p class="test-card-desc">Prepara y abre X (Twitter) con la predicción nacional lista para publicar.</p>
                        <button class="test-btn btn-x" onclick="runTwitterIntent(this)">🐦 Preparar Post en X</button>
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

    <script>
        function switchTab(tabId, event) {
            document.querySelectorAll('.tab-content').forEach(function(c) { c.classList.remove('active'); });
            document.querySelectorAll('.tab-btn').forEach(function(b) { b.classList.remove('active'); });
            
            document.getElementById(tabId).classList.add('active');
            if (event && event.currentTarget) {
                event.currentTarget.classList.add('active');
            }
        }

        window.addEventListener('DOMContentLoaded', function() {
            loadNationalPrediction();
            loadUsers();
            loadRecentAlerts();
            loadConfig();
            updateClock();
            setInterval(updateClock, 1000);
        });

        function updateClock() {
            const clockEl = document.getElementById('clock-time');
            if (!clockEl) return;
            const now = new Date();
            const timeStr = new Intl.DateTimeFormat('es-ES', {
                timeZone: 'Europe/Madrid',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hour12: false
            }).format(now);
            clockEl.textContent = timeStr;
        }

        async function loadConfig() {
            try {
                const resp = await fetch('/api/config');
                const data = await resp.json();
                if (data.success) {
                    if (data.config.daily_forecast_time) {
                        document.getElementById('config-daily-time').value = data.config.daily_forecast_time;
                    }
                    const lastSentVal = document.getElementById('last-sent-val');
                    const statusDot = document.getElementById('status-dot');
                    if (lastSentVal) {
                        const val = data.config.last_daily_sent_id || 'Ninguno';
                        lastSentVal.textContent = val.replace(/"/g, '');
                        if (statusDot) statusDot.style.background = (val && val !== 'Ninguno') ? '#10b981' : '#94a3b8';
                    }

                    if (data.config.telegram_summary_hours) {
                        try {
                            const hours = JSON.parse(data.config.telegram_summary_hours);
                            if (Array.isArray(hours)) document.getElementById('config-tg-hours').value = hours.join(', ');
                        } catch(e){}
                    } else {
                        document.getElementById('config-tg-hours').value = "9, 17";
                    }

                    if (data.config.telegram_summary_levels) {
                        try {
                            const levels = JSON.parse(data.config.telegram_summary_levels);
                            if (Array.isArray(levels)) {
                                document.getElementById('lvl-red').checked = levels.includes('red');
                                document.getElementById('lvl-orange').checked = levels.includes('orange');
                                document.getElementById('lvl-yellow').checked = levels.includes('yellow');
                            }
                        } catch(e){}
                    } else {
                        document.getElementById('lvl-red').checked = true;
                        document.getElementById('lvl-orange').checked = true;
                        document.getElementById('lvl-yellow').checked = false;
                    }

                    if (data.config.twitter_forecast_hours) {
                        try {
                            const hours = JSON.parse(data.config.twitter_forecast_hours);
                            if (Array.isArray(hours)) document.getElementById('config-twitter-hours').value = hours.join(', ');
                        } catch(e){}
                    } else {
                        document.getElementById('config-twitter-hours').value = "8, 20";
                    }

                    document.getElementById('config-aemet-interval').value = data.config.aemet_check_interval_minutes || "15";
                    document.getElementById('config-aemet-retry').value = data.config.aemet_retry_delay_seconds || "2";
                }
            } catch (err) { console.error("Error loading config:", err); }
        }

        async function saveConfig(key, inputId, btn) {
            const value = document.getElementById(inputId).value;
            const resultDiv = document.getElementById('config-result');
            btn.disabled = true;
            resultDiv.className = 'result loading';
            resultDiv.textContent = 'Guardando...';

            try {
                const resp = await fetch('/api/save-config', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ key: key, value: value })
                });
                const data = await resp.json();
                if (data.success) {
                    resultDiv.className = 'result success';
                    resultDiv.textContent = 'Guardado!';
                    if (key === 'daily_forecast_time') loadConfig(); // Refresh sent status
                } else {
                    throw new Error(data.message);
                }
            } catch (err) {
                resultDiv.className = 'result error';
                resultDiv.textContent = 'Error: ' + err.message;
            } finally {
                btn.disabled = false;
                setTimeout(function() { resultDiv.style.display = 'none'; }, 3000);
            }
        }

        async function saveTelegramConfig(btn) {
            const resultDiv = document.getElementById('tg-config-result');
            btn.disabled = true;
            resultDiv.className = 'result loading';
            resultDiv.textContent = 'Guardando...';

            const hoursStr = document.getElementById('config-tg-hours').value;
            const hoursArr = hoursStr.split(',').map(s => parseInt(s.trim(), 10)).filter(n => !isNaN(n));
            
            const levelsArr = [];
            if (document.getElementById('lvl-red').checked) levelsArr.push('red');
            if (document.getElementById('lvl-orange').checked) levelsArr.push('orange');
            if (document.getElementById('lvl-yellow').checked) levelsArr.push('yellow');

            try {
                await fetch('/api/save-config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: 'telegram_summary_hours', value: JSON.stringify(hoursArr) }) });
                await fetch('/api/save-config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: 'telegram_summary_levels', value: JSON.stringify(levelsArr) }) });
                
                resultDiv.className = 'result success';
                resultDiv.textContent = 'Guardado!';
            } catch (err) {
                resultDiv.className = 'result error';
                resultDiv.textContent = 'Error: ' + err.message;
            } finally {
                btn.disabled = false;
            }
        }

        async function saveTwitterConfig(btn) {
            const val = document.getElementById('config-twitter-hours').value;
            const resultDiv = document.getElementById('twitter-config-result');
            btn.disabled = true;
            resultDiv.className = 'result loading';
            resultDiv.textContent = 'Guardando...';

            const hoursArr = val.split(',')
                .map(s => parseInt(s.trim(), 10))
                .filter(n => !isNaN(n) && n >= 0 && n <= 23);

            try {
                const resp = await fetch('/api/save-config', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ key: 'twitter_forecast_hours', value: JSON.stringify(hoursArr) })
                });
                const data = await resp.json();
                if (data.success) {
                    resultDiv.className = 'result success';
                    resultDiv.textContent = 'Configuración de Twitter guardada!';
                } else {
                    throw new Error(data.message);
                }
            } catch (err) {
                resultDiv.className = 'result error';
                resultDiv.textContent = 'Error: ' + err.message;
            } finally {
                btn.disabled = false;
                setTimeout(function() { resultDiv.style.display = 'none'; }, 3000);
            }
        }

        async function saveAemetPerformanceConfig(btn) {
            const intervalVal = document.getElementById('config-aemet-interval').value;
            const retryVal = document.getElementById('config-aemet-retry').value;
            const resultDiv = document.getElementById('aemet-config-result');
            btn.disabled = true;
            resultDiv.className = 'result loading';
            resultDiv.textContent = 'Guardando...';

            try {
                const resp1 = await fetch('/api/save-config', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ key: 'aemet_check_interval_minutes', value: intervalVal })
                });
                const resp2 = await fetch('/api/save-config', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ key: 'aemet_retry_delay_seconds', value: retryVal })
                });

                const d1 = await resp1.json();
                const d2 = await resp2.json();

                if (d1.success && d2.success) {
                    resultDiv.className = 'result success';
                    resultDiv.textContent = 'Ajustes de AEMET guardados con éxito!';
                } else {
                    throw new Error('Error al guardar los parámetros');
                }
            } catch (err) {
                resultDiv.className = 'result error';
                resultDiv.textContent = 'Error: ' + err.message;
            } finally {
                btn.disabled = false;
                setTimeout(function() { resultDiv.style.display = 'none'; }, 3000);
            }
        }

        async function loadUsers() {
            try {
                const resp = await fetch('/api/users');
                const data = await resp.json();
                if (data.success) {
                    // Populate recipient email test dropdowns
                    const emailDropdowns = [document.getElementById('map-to'), document.getElementById('email-to')];
                    const emailOptions = data.users.map(function(u) {
                        return u.email ? '<option value="' + u.email + '">' + u.email + '</option>' : '';
                    }).join('');
                    emailDropdowns.forEach(function(select) {
                        if (select) select.innerHTML = emailOptions || '<option value="">No hay usuarios registrados</option>';
                    });

                    // Populate push user dropdown
                    const pushUserSelect = document.getElementById('push-user');
                    if (pushUserSelect) {
                        const pushOptions = data.users.map(function(u) {
                            return '<option value="' + u.id + '">' + (u.email || u.id) + '</option>';
                        }).join('');
                        pushUserSelect.innerHTML = pushOptions || '<option value="">No hay usuarios registrados</option>';
                    }
                }
            } catch (err) {
                console.error("Error cargando usuarios para tests:", err);
            }
        }

        async function loadRecentAlerts() {
            const dropdowns = [document.getElementById('email-id'), document.getElementById('info-id'), document.getElementById('push-id')];
            try {
                const resp = await fetch('/api/recent-alerts');
                const data = await resp.json();
                if (data.success) {
                    const alertOptions = data.alerts.map(function(a) {
                        const date = new Date(a.created_at).toLocaleDateString('es-ES', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit'
                        });
                        const label = '[' + (a.severity || 'INFO').toUpperCase() + '] ' + a.event + ' (' + (a.area_desc || 'EspaÃ±a') + ') - ' + date;
                        const val = a.aemet_id || a.id;
                        return '<option value="' + val + '">' + label + '</option>';
                    }).join('');
                    dropdowns.forEach(function(select) {
                        if (select) select.innerHTML = alertOptions || '<option value="">No hay alertas registradas</option>';
                    });
                } else {
                    dropdowns.forEach(function(select) {
                        if (select) select.innerHTML = '<option value="">Error al cargar alertas</option>';
                    });
                }
            } catch (err) {
                console.error("Load recent alerts error:", err);
                dropdowns.forEach(function(select) {
                    if (select) select.innerHTML = '<option value="">Error de red</option>';
                });
            }
        }

        async function toggleUserSubscription(input) {
            const email = input.getAttribute('data-email');
            const daily_forecast = input.checked;
            input.disabled = true;
            try {
                const resp = await fetch('/api/update-user-subscription', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email: email, daily_forecast: daily_forecast })
                });
                const data = await resp.json();
                if (!data.success) {
                    alert('Error: ' + data.message);
                    input.checked = !daily_forecast;
                }
            } catch (err) {
                alert('Error de red: ' + err.message);
                input.checked = !daily_forecast;
            } finally {
                input.disabled = false;
            }
        }

        async function loadNationalPrediction() {
            const content = document.getElementById('national-prediction-content');
            try {
                const resp = await fetch('/test-national-prediction');
                const data = await resp.json();
                if (data.success) {
                    content.textContent = data.text;
                } else {
                    content.textContent = 'Error: ' + data.message;
                }
            } catch (err) {
                content.textContent = 'Error: ' + err.message;
            }
        }

        async function runTest(path, btn, params, isJson) {
            const resultDiv = btn.parentElement.querySelector('.result');
            resultDiv.className = 'result loading';
            resultDiv.innerText = 'Ejecutando...';
            resultDiv.style.display = 'block';
            btn.disabled = true;

            try {
                const query = new URLSearchParams();
                if (params) {
                    for (const key in params) {
                        const el = document.getElementById(params[key]);
                        const val = el ? el.value : '';
                        query.append(key, val);
                    }
                }

                const url = path + (query.toString() ? '?' + query.toString() : '');
                const resp = await fetch(url);
                const text = await resp.text();

                resultDiv.className = 'result ' + (resp.ok ? 'success' : 'error');
                if (isJson && resp.ok) {
                    try {
                        const data = JSON.parse(text);
                        if (path === '/test-image' && data.success && data.url) {
                            resultDiv.innerHTML = '<img src="' + data.url + '" style="max-width: 100%; border-radius: 8px; margin-top: 10px;" />';
                        } else {
                            resultDiv.innerText = JSON.stringify(data, null, 2);
                        }
                    } catch (e) {
                        resultDiv.innerText = text;
                    }
                } else {
                    resultDiv.innerText = text;
                }
            } catch (err) {
                resultDiv.className = 'result error';
                resultDiv.textContent = 'Error: ' + err.message;
            } finally {
                btn.disabled = false;
            }
        }

        async function runTwitterIntent(btn) {
            const res = btn.parentElement.querySelector('.result');
            btn.disabled = true;
            res.style.display = 'block';
            res.className = 'result loading';
            res.textContent = 'Preparando...';

            try {
                const textResp = await fetch('/test-twitter');
                const data = await textResp.json();
                if (data.success) {
                    const intentUrl = 'https://twitter.com/intent/tweet?text=' + encodeURIComponent(data.text);
                    window.open(intentUrl, '_blank');
                    res.className = 'result success';
                    res.textContent = 'Ventana abierta!';
                } else {
                    res.className = 'result error';
                    res.textContent = 'Error: ' + data.message;
                }
            } catch (err) {
                res.className = 'result error';
                res.textContent = 'Error: ' + err.message;
            } finally {
                btn.disabled = false;
            }
        }
    </script>
</body>
    `;
}
