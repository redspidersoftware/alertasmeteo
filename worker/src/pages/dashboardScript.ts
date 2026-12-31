/* ── Script del panel de control (extraído de dashboard.ts para acortarlo) ──
   PAGE_DATE_JS se inyecta en dashboard.ts antes de este bloque. */
export const DASHBOARD_SCRIPT = `        function switchTab(tabId, event) {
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
            clockEl.textContent = fmtMadridClock(new Date());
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
                        const date = fmtMadridShort(a.created_at);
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
        }`;
