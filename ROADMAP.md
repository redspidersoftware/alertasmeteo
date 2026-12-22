# Hoja de Ruta — MeteoAlerta

> Planificación de mejoras futuras. Edita este archivo según prioridades y avances.

**Leyenda de estado**: `⬜ Pendiente` · `🔄 En curso` · `✅ Hecho` · `⏸️ Pausado`

---

## Versión actual

- **Versión**: 3.1.0 (`package.json`)
- **Último foco**: enrutado a react-router, estado del CI en el admin, cobertura de tests (116), consolidación de docs, revisión completa del user flow (26 hallazgos: **críticos ✅, altos ✅ y medios ✅ resueltos** — con 1 aplazado: i18n), manual de admin integrado en el panel e inventario de zonas AEMET sin CP.

---

## Revisión del user flow (2026-12-17) — Críticos

> Hallazgos que impiden completar un flujo. Revisión completa con `archivo:línea` en el informe de la sesión.

- ✅ **Recuperar contraseña**: enlace "¿Olvidaste tu contraseña?" ahora abre un formulario inline que llama a `resetPassword()` (Supabase nativo con fallback al Worker). Incluye pantalla de **nueva contraseña** al abrir el enlace (`PASSWORD_RECOVERY` en `AuthContext`).
- ✅ **Baja de cuenta desde la app**: nueva entrada "Darse de baja / Eliminar cuenta" en Ajustes → `/unsubscribe`, con aviso de que la acción es irreversible.
- ✅ **Error real en login (usuario y admin)**: `AuthContext.login()` devuelve el mensaje real (distingue `Email not confirmed`, credenciales y rate-limit); el login del admin usa `extractFnError` para mostrar el motivo del body JSON.
- ✅ **EULA accesible**: enlazado desde el footer de login y desde el modal de ToS (antes ruta huérfana). Unificado el contenido con los Términos de Servicio: fecha común (18-dic-2026), título "Licencia de Usuario Final (EULA)", canales reales (email/push/Telegram, sin WhatsApp), campos reales de registro (sin teléfono obligatorio) y aviso de cambios con 15 días de antelación (alineado con ToS §6).
- ✅ **Spinner infinito en pestaña Info**: estados de carga/error con botón **Reintentar** en la tarjeta de Predicción Nacional.
- ✅ **Preferencias que filtran de verdad**: nuevo `src/services/alertFilter.ts` aplica severidad y fenómeno (con reglas seguras: severidad `unknown` y eventos no clasificables nunca se ocultan). 10 tests.
- ✅ **`window.alert()` nativo**: sustituido por feedback inline en Ajustes (guardar) y "¡Copiado!" en el botón de copiar enlace.

## Revisión del user flow — Altos

- ✅ **Estado de carga de sesión**: `AuthContext` expone `initializing` (espera a `getSession` + carga del perfil) y `NuevaPage` muestra un splash mientras dura → sin parpadeo de la pantalla de login en cada carga.
- ✅ **Deep-links de push con 0 alertas**: el efecto espera a la sesión y a `!alertsLoading`, procesa `?alert=`/`?tab=` aunque la lista esté vacía o la carga haya fallado, y limpia la URL.
- ✅ **"Tu zona" filtra de verdad**: nuevo botón **"Mi zona"** en la cabecera de la lista que filtra por el CP del usuario (con estado vacío propio "Sin alertas en tu zona" y opción de ver todas); la query a `postal_code_mapping` maneja ahora carga y error (aviso + filtro desactivado).
- ✅ **Offline global**: hook `src/hooks/useOnlineStatus.ts` con banner "Sin conexión a internet" y guardas en login, registro, recuperación de contraseña, guardar ajustes y push.
- ✅ **Push**: `usePushNotifications` expone `error` visible en Ajustes (antes solo `console.error`), comprueba `navigator.onLine` y **re-liga la suscripción existente al usuario actual** al cambiar de cuenta (clave `meteoalerta-push-linked-user` en localStorage).
- ✅ **Admin: test fallido conserva el detalle**: `invoke()` incluye `data.text` del Worker (máx. 2000 car.) en vez del genérico "Error en la API" → el análisis de las 14 TestCards es alcanzable.
- ✅ **Admin: peticiones duplicadas**: guardas `inFlight` en los 8 loaders; el buscador global lanza una sola `loadWeather` (antes `goto` + carga explícita = 2 peticiones); el mapa ya no re-descarga las 38 páginas de CP si están en memoria.
- ✅ **Admin: `logout()` incompleto**: limpia además `meteoalerta-ci-status` (`CI_CACHE_KEY` exportada), `testSel` (nuevo `reset()`), filtros (`wForm`, `lForm`, `postalProgress`), búsquedas, paginación y `lastRefresh`.
- ✅ **Admin: refrescos solapados y datos caducos**: `loaded` pasó de `Set` a `Map` con TTL (5 min; CP 10 min) → al re-entrar en una pestaña caducada se recarga; el auto-refresco se salta si hay una carga en curso.

## Revisión del user flow — Medios

- ✅ **Perfil con datos falsos**: eliminado el fallback "Carlos Rodríguez / carlos@meteoalerta.es" y "Suscripción Premium" (ahora muestra el nombre o email real de la cuenta y "Alertas Meteo"); el badge de editar avatar (sin `onClick`) se quitó al no existir subida de avatar.
- ✅ **Teléfono**: la documentación ya no lo menciona — ToS §3 (vinculación por bot, sin "teléfono en Ajustes"), ToS §5 (datos eliminados sin teléfono) y Política de Privacidad §1 (solo "Telegram ID (Opcional)"); el EULA ya estaba sin teléfono tras la unificación.
- ⏸️ **Idioma `en` inalcanzable**: *aplazado por decisión del usuario* junto con «Internacionalización completa» (Medio plazo). La app está casi toda en español hardcodeado; un selector ahora produciría una interfaz mixta. `setLanguage` queda sin consumidor hasta que se retome el i18n.
- ✅ **Links de compartir hardcodeados**: helper `alertLink()` con `window.location.origin` para compartir por WhatsApp/Telegram/copy (el enlace legal del ToS conserva el dominio canónico).
- ✅ **Formulario de contacto**: `send-confirmation` ya no incluye el footer "Darse de baja y eliminar mi cuenta" en los emails de contacto (iban al buzón de soporte); solo queda el pie automático neutro.
- ✅ **Admin: varios**:
  - `window.open` de X se abre **síncrono** (antes tras el `await` → popup bloqueado; si aún así se bloquea, se ofrece el texto para copiar).
  - **Cron con confirmación**: tile de servicios y TestCard "Ejecutar Cron" piden confirmación (puede enviar notificaciones reales); `askThenRun` acepta título/etiqueta propios.
  - **Auditoría sin carrera**: `logAudit` se serializa en una cadena con `auditRef` (dos acciones seguidas ya no se pisan); la importación CSV de CP ahora **queda auditada** (`onImported` en `PostalTools`).
  - **Timeout de 30 s en `invoke()`**: si una Edge Function se cuelga se muestra "La petición tardó demasiado…" en vez de un spinner eterno.
- ✅ **Admin: errores de carga solo toast**: estados en línea con botón **Reintentar** en Alertas, Notificaciones, Mapa y Configuración; en Config, si falla y `cfg` está vacío **no se pinta el formulario** (evita confundir los valores por defecto con los reales) y en Mapa se avisa en vez de enseñar "Sin alertas activas" engañoso.
- ✅ **Admin: `loadWorkerData` sin Loading/Empty**: ahora expone `workerLoading`/`workerError` con banner de error + **Reintentar** y esqueleto de carga en la pestaña Tests (los selects ya no quedan con "No hay datos disponibles" sin explicación).
- ✅ **Borrado de usuario con fallo parcial**: `admin-api` borra primero `auth.users` (si falla, no se borra nada) y después `public.users`; si esto último falla responde `success + warning` que el panel muestra. *(Function ya redesplegada.)*
- ✅ **Código muerto a limpiar**: eliminados `AlertFilter.tsx`, `public/sw-push.js` (el SW real es `src/sw.ts`), `validatePhone` (y sus 2 tests → 105 en total) y las claves huérfanas `form.eula*`; `resetPassword`/`updatePassword` ya tienen consumidor desde los críticos.

## Próximos pasos (corto plazo)

- ✅ **Revisar alertas sin ningún CP que las reciba / zonas AEMET sin CP** *(prioridad)*: nueva tarjeta **"Zonas AEMET sin ningún CP"** en la pestaña Códigos Postales:
  1. **Inventario de brechas**: helper puro `gapZones` (con tests) cruza el catálogo de zonas de AEMET —alertas **activas y archivadas** (hasta 500 de cada tipo, sin endpoint nuevo del Worker)— con `postal_code_mapping` → zonas con **0 CP**, con nombre original, nº de alertas activas, severidad, vigencia y última actividad (reutiliza `normalizeZone`; cada zona cuenta una vez por alerta).
  2. **Vista revisable**: la lista de 8 alertas sin cobertura sigue como resumen y la nueva tabla añade **búsqueda, paginación (25/pág) y orden** por zona, activas, vigencia y última actividad, sin ese límite; chips de resumen (sin CP / con alertas activas / alertas analizadas) y botón **Reanalizar**.
  3. **Cierre del hueco desde la vista**: por fila, **"Mapear CP"** (abre el `postalModal` con la zona precargada) y **"Ver alertas"** (salta a Alertas con el filtro de zona); y un **aviso toast ámbar** cuando aparece una zona nueva sin CP (snapshot en `localStorage`; la primera vez se siembra sin avisar). El Panel refresca el inventario con su auto-refresh, así que el aviso salta aunque el admin esté en otra pestaña.
  - Bonus: se aprovecha `orphanZones` (antes sin uso en pantallas) como aviso informativo de zonas de la base que AEMET no menciona.

- ✅ Revisar y **limpiar los archivos `*_FIX.md`** → consolidados en [TROUBLESHOOTING.md](TROUBLESHOOTING.md).
- ✅ **Correos con diseño moderno**: plantilla HTML responsive con identidad MeteoAlerta — cabecera en degradado, tarjeta, chips de severidad, botón CTA, footer con baja y soporte móvil — aplicada a **todos los correos del sistema**:
  - `send-confirmation` (Supabase): prueba SMTP, contacto y preferencias.
  - **Worker de Cloudflare** (en [`worker/`](worker), desplegado con `npm run deploy` desde esa carpeta): alertas a usuarios (`getGroupedAlertsHtml`, con chip de nivel y footer de baja), recuperar contraseña, informe diario (tiles en tabla, compatibles con Outlook) y mapa por email. Helpers compartidos `maPage`/`maPill`/`maButton` en `worker/src/index.ts`.
  - Quedan fuera las plantillas de bienvenida/recuperación de Supabase (se editan en el dashboard) y el resto de plantillas de texto del Worker (Telegram/push, no son HTML).
- ✅ **README en español** (o bilingüe) + enlaces a toda la documentación nueva. (ver commit `11349fa`)
- ✅ Revisar la **política RLS abierta** (`Allow all auth users to read all profiles`) — eliminada del esquema; el admin usa `admin-api` con Service Role. *(migración: `drop policy if exists ...` en Supabase)*
- ✅ Añadir **CI en GitHub Actions** (lint + test + build en cada PR). Activo en `.github/workflows/ci.yml`.
- ✅ Completar **cobertura de tests** (componentes y hooks principales): 15 archivos / 116 tests.
- ✅ **Arreglar el enrutado** → migrado a `react-router-dom` (rutas declarativas, 404, `<Link>`, `useSearchParams`).

## Medio plazo

- ✅ **Manual de usuario del panel de administrador**: [MANUAL_ADMIN.md](MANUAL_ADMIN.md) con acceso/login (errores y caducidad del token), cabecera y comportamiento global, las 8 pestañas, estado del CI y tests del Worker, flujos paso a paso ("cómo enviar un email de prueba", "cómo importar CP", "qué hacer si el token caduca", "cómo verificar el CI", "cómo probar un servicio") y tabla de solución de problemas. Enlazado desde ADMIN.md y README.md e **integrado en el panel** (botón "Manual" en la cabecera + enlace "Ver el manual" en el login, visor con `marked` que renderiza el mismo archivo → fuente única). *(Sin capturas: guía 100 % de texto, evita imágenes desactualizables.)*

- ⬜ **Gestión de incidencias meteorológicas**: historial y evolución de alertas por zona.
- ⬜ **Suscripción por zona/código postal**: avisos de zonas distintas a la del usuario.
- ⬜ **Emails transaccionales**: bienvenida, resumen diario, alertas relevantes (ya hay base con `send-confirmation`).
- ⬜ **Favoritos / alertas guardadas** por usuario.
- ⬜ **Modo widget embebible** (iframe) para sitios de terceros.
- ⬜ **Mejoras de rendimiento**: precarga de tiles, virtualización de listas largas.
- ⬜ **Auditoría de accesibilidad completa** (WCAG 2.1 AA) con herramientas automatizadas.
- ⬜ **Internacionalización completa**: revisar claves de `LanguageProvider` y añadir tests de i18n.

## Largo plazo

- ⬜ App ** nativa** (Capacitor/React Native) reutilizando la lógica de servicios.
- ⬜ **Predicciones** por localidad además de avisos.
- ⬜ Integración con **más fuentes** (MeteoGalicia, AEMET por autonomías…).
- ⬜ **Multi-país** (extendiendo el modelo CAP más allá de España).
- ⬜ Panel admin con **roles** (admin/operador) y 2FA.

---

## Worker de Cloudflare — auditoría y mejoras

> Auditoría del 19-dic-2026 sobre `src/index.ts` del Worker (~4.500 líneas en aquel momento). El código vive ahora en [`worker/`](worker) de este repo (traído el 20-dic-2026) y son ~3.700 tras extraer el HTML a `worker/src/pages/`. Las referencias `línea:` de esta sección corresponden al archivo de la auditoría, previo a esos cambios. Despliegue: `npm run deploy` desde `worker/`.

### Seguridad — ✅ hechos (2026-12-20, Worker v`cbfaeab8`)

- ✅ **`SESSION_SECRET` obligatorio** (antes: `env.SESSION_SECRET || 'default-secret-change-me'` → cualquiera podía forjar un token): ahora `requireSessionSecret()` lanza un error claro si falta el secret o si sigue con el valor por defecto, y **solo se valida donde se usa** (login y verificación de sesión) para no tumbar rutas públicas como `/api/alerts` o el webhook de Telegram. *Comprobado con `wrangler secret list`: el secret ya estaba configurado, así que no ha hecho falta cambiar nada.*
- ✅ **Token de sesión con caducidad (12 h) y revocación real** (antes: `HMAC(username)` → idéntico en cada login y válido para siempre; el `Max-Age=86400` era cosmético): formato `firma.iat.exp`, la firma HMAC cubre usuario y las dos fechas, y la cookie caduca a las 12 h. **Logout de verdad**: `/logout` escribe `dashboard_session_not_before` y todo token emitido antes de ese instante deja de valer → se cierran todas las sesiones abiertas, no solo la del navegador. *Los tokens antiguos se rechazan (302 al login) y las Edge Functions renuevan solas su cookie en el siguiente request.*
- ✅ **Rate-limit en el login** (antes: cero intentos, cero delay, comparación `===`): contador persistente en `app_config` por **usuario** (5 fallos → 15 min de bloqueo) y por **IP** (20 fallos → 15 min), respuesta **429** con `Retry-After`, retardo de 400 ms en cada fallo y reset al acertar. Usuario y contraseña se comparan en **tiempo constante** (`timingSafeEqualStr`). Además, dos cadenas vacías ya no validaban el login.
- ✅ **Contraseña del dashboard con hash** (antes: texto plano en `app_config`, legible desde cualquier query): se guarda como `hmac-sha256$<salt>$<hash>` (HMAC-SHA256 con `SESSION_SECRET` como clave y salt aleatorio de 16 bytes). **Auto-migración**: en el primer login correcto el valor en claro se reescribe solo como hash, sin tocar nada a mano. Se eligió HMAC en vez de bcrypt/PBKDF2 por el límite de **CPU por request** de Workers (60 000 iteraciones de PBKDF2 ≈ 29 ms > los 10 ms del plan gratuito). *Si algún día rotas `SESSION_SECRET`, restablece la contraseña dejando el valor nuevo en claro en `app_config.dashboard_pass`: se volverá a hashear en el siguiente login.*
- ✅ **CORS con lista blanca** (antes: se reflejaba cualquier `Origin` con `Allow-Credentials: true`, y los handlers llevaban `'*'` hardcodeado): solo se emite `Access-Control-Allow-Origin` para `https://alertasmeteo.vercel.app`, `https://www.alertasmeteo.vercel.app`, el propio Worker y `localhost:5173`/`127.0.0.1:5173` (desarrollo), ampliable con la variable de entorno `CORS_ORIGINS` (separada por comas). El wrapper `fetch` es la puerta única: **borra** cualquier cabecera heredada del handler y solo la reinserta si el origen está permitido; `Vary: Origin` va siempre. *Verificado en producción: origen atacante y dominio falso → sin cabecera; permitidos → eco correcto.*
- ✅ **Rutas de test ya no son públicas** (hallazgo extra de esta revisión): `/test-cron`, `/test-notify-only`, `/test-summary` y `/test-telegram-summary` estaban **exentas de sesión** → cualquiera podía lanzar el cron real (descarga y procesa alertas, notifica a usuarios) o spamear el canal de Telegram. El panel no las llama a pelo: pasa por el proxy `admin-worker`, que autentica contra el Worker con cookie, así que ahora exigen sesión como el resto de rutas.
- ✅ **Endpoints de push protegidos** *(resuelto el 2026-12-22)*: `/api/push-subscribe` y `/api/push-unsubscribe` exigen **Origin de la lista blanca** (el navegador siempre lo manda en una petición cruzada; sin Origin o con origen ajeno → 403) y tienen **rate-limit por IP** (10/min, persistente en `app_config`, `Retry-After`). Además se valida la forma del payload: `endpoint` debe ser `https://` y `user_id` un UUID → no se cuela basura en `push_subscriptions`.
- ✅ **`app_config` con RLS abierto a la clave anónima** *(crítico — **resuelto el 2026-12-22**)*: comprobado el 20-dic-2026, la `VITE_SUPABASE_ANON_KEY` (pública, va en el bundle) podía **leer, actualizar y borrar** las 16 filas de `app_config` → incluidas `dashboard_pass` **en claro**, `dashboard_user` y `admin_audit_log` (es decir: cualquiera podía leer la contraseña del panel o cambiarla por la suya). Ejecutado el SQL en el SQL Editor (`enable row level security` + `revoke all ... from anon, authenticated` y el `drop policy` de `public.users`) y **verificado contra producción con la clave pública**: `GET /app_config?key=eq.dashboard_pass` → **401 (42501)**, igual que `PATCH` y `DELETE`; con Service Role sigue en **200**, así que el Worker y las Edge Functions no se ven afectados. `users` con la clave pública devuelve **0 filas**.
- ✅ **Key de AEMET pública en el frontend** *(resuelto el 2026-12-22)*: la web ya **no llama a AEMET ni lleva la clave** — `getNationalPrediction()` pide `GET /api/national-prediction` al Worker, que descarga el texto con `AEMET_API_KEY` (secret del Worker) y lo cachea **10 min en la Cache API de Cloudflare** (sobrevive entre *isolates*; si AEMET falla sirve el último bueno, `stale`; 30 peticiones/min por IP). Verificado en producción: 1ª llamada ~1 s, siguientes ~200 ms `cached=true`. Verificado en el bundle: **sin `opendata.aemet.es`, sin la clave y sin `axios`** (dependencia eliminada del `package.json`). El test «Conexión AEMET» del panel pasa ahora por el proxy autenticado `admin-worker` (`/test-national-prediction`). *Vercel ya no necesita la variable `VITE_AEMET_API_KEY` (se quitó de `.env`, `.env.example` y la documentación); `debug_aemet.js` (script de depuración obsoleto) se borró.*

### Robustez — ✅ hechos (2026-12-19/20, Worker v`0de81def`)

- ✅ **Lock en el cron anti-solape**: `runAlertsCheck()` reclama un lock con TTL de 10 min (`alerts_check_lock_until` en `app_config`) **antes** de trabajar y lo libera en `finally`; si el proceso muere, el TTL lo expira solo. `last_alerts_check_time` se marca al inicio (antes se actualizaba al terminar → con ejecuciones >15 min podían solaparse dos). Si hay lock activo, la ejecución se salta con log `warn`. También se usa para el fallback cuando falla la lectura de config.
- ✅ **Aviso automático cuando el cron falla**: `recordCronResult()` lleva el contador de fallos consecutivos por tarea (`alerts_check_fail_count`, `daily_forecast_fail_count`, `daily_summary_fail_count`, `twitter_fail_count`); se resetea al recuperarse y **a los 3 fallos seguidos avisa por Telegram** (chat de administración, sin `parse_mode` para que los mensajes de error con caracteres Markdown no rompan el envío) **con fallback a email** (GMAIL_USER), y después cada 12 fallos (≈1 h). Si Supabase está caído y no se puede persistir el contador, avisa en cuanto hay un fallo. `handleAlerts` ahora **relanza el error** (antes lo tragaba con `console.error`) para que el runner lo cuente; `/test-cron` manual sigue capturándolo.
- ✅ **Resumen diario: solo se marca como enviado si el envío funciona** (bug, v`0de81def`): antes `await sendDailySummary(env)` se ignoraba el resultado y `last_daily_summary_date` se escribía igual → si el SMTP fallaba, el informe de las 22 h **no se volvía a intentar hasta el día siguiente**. Ahora se comprueba `success`, se registra en el contador de fallos y, si falla, **no se escribe el flag** (el siguiente cron reintenta).
- ✅ **Twitter con contador de fallos** (v`0de81def`): si el webhook de Make.com y la API de X fallan, el fallo se registra con `twitter_fail_count` y dispara el aviso a los 3 fallos seguidos; solo se cuenta si hay canal configurado (si no, no es un fallo). El `last_twitter_sent_id` sigue escribiéndose solo al publicar → reintento automático en la siguiente hora.
- ✅ **Logs estructurados**: helper `log.info/warn/error(scope, msg, ctx)` que emite **una línea JSON por evento** (`ts`, `level`, `scope`, `message` + contexto) → fácil de filtrar en Cloudflare → Workers → Logs. Aplicado a todo el flujo del cron (`scheduled`, lock, contadores, alertas, diario, Twitter) y a las entradas/salidas de `handleAlerts`. **Además, todos los `console.*` existentes (~92) se envuelven automáticamente** al arrancar el Worker: el wrapper extrae el prefijo `[Tag]` del mensaje como `scope` y reemite JSON, así que la migración queda cubierta sin tocarlos uno a uno (la consola original se captura antes de envolver para evitar bucles).

### Mantenimiento y estructura

- ✅ **Un único archivo de ~3.700 líneas** *(resuelto el 2026-12-21)*: además del HTML (6 páginas en `src/pages/*.ts`, ver *Rápidos*), la lógica se extrajo a **10 módulos** en `worker/src/`: `auth.ts` (CORS, sesiones, contraseñas, rate-limit), `emails.ts` (transportador SMTP + plantillas `ma*` + link de baja), `notifications.ts` (Telegram/email agrupado/push), `severity.ts` (constantes de severidad), `maps.ts` (mapa AEMET, polilínea, fetch con reintentos), `config.ts` (`cfgGet/cfgSet` + lock/contadores), `log.ts` (log estructurado), `env.ts`, `types.ts` (entidades) y `pages/`. **`index.ts` queda en ~2.400 líneas** con rutas + cron + AEMET (era 5.411). Cada bloque se validó con `tsc --noEmit` y `wrangler deploy --dry-run` (bundle ~1.183 KiB).
- ✅ **Sin `tsconfig`, lint ni tests propios** *(resuelto el 2026-12-21)*: el código del Worker ya está **versionado en [`worker/`](worker)** de este repo (src + `wrangler.toml` + `package.json` + `.gitignore`, validado con `npm run check`), excluido del lint/tests de la raíz a propósito (deps y globals propias de Workers). Ahora tiene **`tsconfig.json` (strict)**, **`eslint.config.mjs`** (`npm run lint`, 0 errores/0 warnings), **vitest** con **21 tests** (`npm test`: auth, severidad y links de baja) y **job `worker` en el CI** (lint + typecheck + test + dry-run). *La carpeta antigua `C:\Users\ochen\Documents\telegramMensaje` (4.080 ficheros, 187 MB) se **eliminó** el 2026-12-20: se rescataron los 4 SQL de esquema (`supabase/legacy/`) y el script del webhook de Telegram (`worker/scripts/`); el resto era basura histórica (logs, PNGs, scripts de parcheo). Copia de seguridad en `%TEMP%\opencode\telegramMensaje-worker-antiguo.zip`.*
- ✅ **`nodemailer.createTransport` duplicados** *(resuelto el 2026-12-21)*: los **6** transportes (5 `service:'gmail'` idénticos + 1 con `host/puerto` a mano) se unificaron en `getMailTransport(env)` de `emails.ts`, que además añade `connectionTimeout`/`socketTimeout` de 15 s a todos (antes solo los tenía el de Gmail con host explícito).
- ✅ **~71 usos de `: any` y mapas de severidad duplicados** *(resuelto el 2026-12-21)*: **0 `: any` explícitos** (antes 71; se tiparon entidades en `types.ts` —`AlertRow`, `NotificationLogRow`, `PushSubRow`, cuerpos de petición…— y los `catch (x: any)` pasaron a `catch (x)` con `useUnknownInCatchVariables: false`), y los **~13 mapas de severidad/emoji/color** duplicados se unificaron en `severity.ts` (`SEVERITY_LABEL/EMOJI/COLOR/RANK/…` + helpers `severityLabel()`, `severityEmoji()`, `compareSeverityDesc()`…). De paso se borró código muerto: `sendPushNotifications` (sin llamadas), 2 bloques `payload`/`pushSubscription` duplicados, `REGION_COORDS`+`getApproximateCoord` y el `textBody` no usado.
- ✅ **Links de baja sin token** en los correos de alertas *(resuelto el 2026-12-21)*: `buildUnsubscribeUrl(email, env)` de `emails.ts` firma `HMAC-SHA256(UNSUBSCRIBE_SECRET, "email|exp")` con **caducidad de 90 días** → `/unsubscribe?email=…&token=<hex>.<exp>`. El secret está en Worker (`wrangler secret put`) y Supabase (`supabase secrets set`), y `direct-unsubscribe` verifica el formato nuevo **sin caducidad → 401** (verificado en producción: token válido → 200, caducado → 401). *Los tokens antiguos sin caducidad se siguen aceptando por compatibilidad con los correos ya enviados.*

### Rápidos — ✅ hechos (2026-12-20, Worker v`5a99690b`)

- ✅ **`from` de los correos unificado**: todos los correos del Worker salen ahora de `"MeteoAlerta"` (antes 5 iban de `"MeteoAlerta España"` y 1 de `"MeteoAlerta"`), igual que `send-confirmation`, y también se unificó la firma de texto (`© 2026 MeteoAlerta.`). El título de los mensajes de Telegram (`⛅ MeteoAlerta España`) no es un correo: se queda como estaba.
- ✅ **HTML del panel fuera de `index.ts`**: las 6 páginas (Códigos Postales, Usuarios, Alertas Activas, Registro de Notificaciones, Panel de Control y Acceso) viven ahora en `src/pages/*.ts` (`postalCodes.ts`, `users.ts`, `alerts.ts`, `logs.ts`, `dashboard.ts`, `login.ts`) con cabecera que explica de dónde vienen. `index.ts` baja de **5.411 a 3.679 líneas** (272 KB → 184 KB). Se usan módulos TS en vez de `?raw` porque Wrangler/esbuild no permite configurar loaders de importación. *Verificado: el bundle contiene las 6 páginas (`</html>` ×6), `/login` sirve el HTML completo en producción y las 6 importaciones las valida esbuild.*

---

## Deuda técnica conocida

| Útem | Detalle |
|---|---|
| Enrutado | ~~`App.tsx` usa `window.location.pathname`~~ → **resuelto**: migrado a `react-router-dom` (rutas declarativas, 404, `<Link>`, `useSearchParams`). |
| Política RLS abierta | ~~Cualquier usuario autenticado lee todos los perfiles~~ → **resuelto**: política eliminada del esquema (pendiente ejecutar el `drop policy` en Supabase). |
| Archivos `*_FIX.md` | ~~Notas históricas~~ → **resuelto**: consolidados en TROUBLESHOOTING.md. |
| Claves con fallback | ~~`src/lib/supabase.ts` tiene URL/keys por defecto hardcodeadas~~ → **resuelto el 2026-12-21**: sin fallbacks; si faltan `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY`, `vite build` **falla a propósito** (`vite.config.ts` conserva el último deployment bueno en Vercel en vez de publicar un bundle roto) y en dev se lanza un error claro. En tests (MODE=test) se usa un cliente dummy. *CI: los valores públicos están en el paso `build` de `ci.yml`; en Vercel deben seguir en Settings → Environment Variables.* |
| Worker fuera del repo | ~~El Cloudflare Worker no estaba en este repositorio~~ → **resuelto el 2026-12-20**: el código vive en [`worker/`](worker) (src + `wrangler.toml` + `package.json`), versionado con git, con `.dev.vars` fuera del control de versiones y scripts `npm run dev\|check\|deploy\|tail`. La carpeta antigua `C:\Users\ochen\Documents\telegramMensaje` se **eliminó** el mismo día (respaldo en `%TEMP%\opencode\telegramMensaje-worker-antiguo.zip`). |
| `dist/` versionado | ~~`dist/` está en `.gitignore`, pero si hay artifacts sueltos, revisar~~ → **verificado el 2026-12-21**: `git ls-files dist` → **0 ficheros trackeados**. |
| **Seguridad: firma HMAC** | ~~`admin-api/index.ts:29` y `admin-worker/index.ts:48` comparan con `===` en vez de `timingSafeEqual`~~ → **resuelto el 2026-12-21**: ambas usan comparación a tiempo constante (mismo helper que `admin-auth`). |
| **Seguridad: link de baja sin caducidad** | ~~`direct-unsubscribe` firma solo `email` → el enlace es válido para siempre~~ → **resuelto el 2026-12-21**: formato `<hex>.<exp>` (HMAC de `email|exp`, 90 días) generado por el Worker y `send-confirmation`; verificado en producción (caducado → 401). El secret `UNSUBSCRIBE_SECRET` está en Worker y Supabase. |
| **Seguridad: login admin sin rate-limit** | ~~`admin-auth/index.ts` solo tiene 500 ms de delay fijo: sin contador de intentos ni lockout; CORS `*`~~ → **resuelto el 2026-12-21**: contador persistente en `app_config` (**5 fallos en 15 min → bloqueo de 15 min** con `Retry-After`, reset al acertar, delay de 500 ms) y **CORS con lista blanca** (app + localhost + `CORS_ORIGINS`), igual que el Worker. |
| **Seguridad: token sin revocación** | ~~El token HMAC (12 h) no se puede invalidar antes de tiempo, ni al pulsar "Salir"~~ → **resuelto el 2026-12-21**: "Salir" llama a `admin-auth` con `action:'logout'`, que escribe `admin_token_not_before` en `app_config`; `admin-api` y `admin-worker` invalidan los tokens emitidos antes de esa fecha (caché de 30 s por isolado). *Los tokens emitidos tras el logout vuelven a valer.* |
| **Seguridad: borrado de usuario** | ~~`delete-user` sin protección propia ni log de intentos (solo la password de Supabase)~~ → **resuelto el 2026-12-21**: rate-limit por IP (**10 fallos en 10 min → bloqueo de 15 min** con `Retry-After`, IP guardada como hash) y **cada intento queda en el registro de auditoría** del panel (`admin_audit_log`: rechazos, bloqueos, éxitos y fallos de borrado). |
| **Seguridad: correo abierto** | ~~`send-confirmation` enviaba un correo a **cualquier dirección** sin identificarse, y su `GET` disparaba un correo de prueba sin pedir nada~~ → **resuelto el 2026-12-22**: los correos de preferencias solo se envían al **correo del usuario autenticado** (JWT de la sesión + comparación con el destino, 401/403 si no coincide), el `GET` de prueba exige `Authorization: Bearer <ADMIN_PASS>`, **rate-limit de 6 envíos/min por IP** (429 + `Retry-After`), CORS con lista blanca y los 500 ya no devuelven `err.message`. |
| **Seguridad: enlaces de baja eternos** | ~~`direct-unsubscribe` aceptaba los tokens antiguos (sin caducidad) **para siempre**, comparados con `===`~~ → **resuelto el 2026-12-22**: comparación a tiempo constante, CORS con lista blanca y los tokens antiguos solo se aceptan **hasta el 2027-03-21** (90 días de margen para los correos ya enviados); después → 401. |

---

## Revisión integral del proyecto (2026-12-22)

Revisión completa (frontend, Edge Functions, Worker, base de datos y dependencias). Lo **cerrado en esta tanda** está en la tabla de arriba y en *Seguridad*; esto es lo que queda.

### ⬜ Mejoras propuestas — pendientes

**Edge Functions (`supabase/functions/`)**
- ✅ **Código repetido 4 veces** *(hecho el 2026-12-22)*: `ALLOWED_ORIGINS` + `corsFor()` estaba copiado en **6** funciones, `timingSafeEqual` en **5**, `verifyToken` + revocación + caché eran **idénticos línea por línea** en `admin-api` y `admin-worker`, y `cfgGet`/`cfgSet` en 2 → extraído a **`supabase/functions/_shared/`** (carpetas con `_` no se despliegan como función): **`cors.ts`** (lista blanca + `corsFor` + `timingSafeEqual`), **`config.ts`** (`cfgGet`/`cfgSet`) y **`admin-token.ts`** (`verifyToken` + `getTokenNotBefore` + caché de 30 s). Resultado: **-322 líneas** en las 6 funciones, +132 en `_shared/` (ahorro neto ~180) y **un solo sitio que tocar**. Las 6 desplegadas y verificadas en producción: CORS refleja el origen permitido y lo omite en el atacante, `verifyToken` rechaza tokens falsos (401), `cfgSet` escribe los contadores de rate-limit (leídos con Service Role) y `delete-user` sigue bloqueando a los 10 fallos.
- ✅ **3 implementaciones del borrado de cuenta** *(hecho el 2026-12-22)*: `delete-user`, `direct-unsubscribe` y `admin-api action=delete` tenían órdenes de borrado distintos → unificadas en **`supabase/functions/_shared/delete-account.ts`**. Al unificar se descubrió que **el orden «Auth primero» de `admin-api` estaba roto en producción**: `public.users.id` tenía clave foránea hacia `auth.users.id` **sin `ON DELETE CASCADE`** (`supabase_schema.sql`), así que GoTrue devolvía **23503 «Database error deleting user»**. Orden unificado **perfil → Auth** (comprobado en producción: 23503 al revés, 200 con este orden), con **restauración del perfil** si Auth falla después (no se queda la cuenta a medias) y **404 → éxito** si la cuenta ya no existía. Verificado en vivo: cuenta de prueba con perfil y suscripción push → `delete-user` 200, Auth y perfil borrados, reintento 401 limpio. *Posteriormente (mismo día) se ejecutó en producción el SQL que añade `ON DELETE CASCADE` a esa FK, así que ya no depende del orden; se mantiene perfil → Auth por consistencia.*
- ✅ **`err.message` en crudo** en los 500 de `admin-api`, `admin-worker`, `delete-user` *(hecho el 2026-12-22; `admin-auth` incluido de paso, tenía lo mismo)*: nuevo **`supabase/functions/_shared/errors.ts`** con `HttpError` (mensaje propio + status) y `toHttpError` (genérico «Error interno. Inténtalo de nuevo en unos segundos.» + detalle solo en el log). Los errores de validación pasan a **400** (p. ej. `delete-user` sin `email` devolvía 500 crudo) y ningún 500 devuelve ya el mensaje de Supabase/Auth/Worker. `send-confirmation` y `direct-unsubscribe` ya lo tenían; ahora las 6 funcionan igual.

**Base de datos**
- ✅ **`push_subscriptions` legible con la clave pública** *(hallazgo el 2026-12-22, **cerrado el mismo día**)*: `GET .../rest/v1/push_subscriptions` con la clave anónima devolvía **200 con datos** (endpoint del dispositivo + claves `p256dh`/`auth` + `user_id`) → cualquiera podría enviar notificaciones push a cualquier usuario. Solo la usa el Worker (Service Role). *Ejecutado y verificado: con la clave pública → **401 (42501)**, con Service Role → **200**.*
- ✅ **`notification_logs` legible con la clave pública** *(ídem, **cerrado el mismo día**)*: devolvía **200 con datos** (a quién se le envió qué correo/push y cuándo). Solo la usa el Worker. *Verificado: anon → **401**, Service Role → **200**.*
- ✅ **`postal_code_mapping` escribible por cualquiera** *(ídem, **cerrado el mismo día**)*: con la clave pública se podía **INSERTAR (201)** → alterar el mapeo código postal → zona AEMET. La web solo lee esa tabla. *Verificado: anon `SELECT` → **200 con datos** (NuevaPage sigue funcionando), anon `INSERT` → **401**, Service Role → **200**.*
- ⬜ **`idx_notification_logs_dedup` definida de dos formas incompatibles** con el mismo nombre en `legacy/fix_notification_dedup.sql` y `legacy/update_notification_logs.sql` → con `IF NOT EXISTS` el segundo se salta en silencio y una de las dos deduplicaciones puede no existir en la BD real. Unificar y verificar cuál está viva.
- ⬜ **Sin carpeta `migrations/`**: el esquema vive en 5 ficheros (`supabase_schema.sql` + `legacy/`), uno con `CREATE TABLE` sin `IF NOT EXISTS` (no reejecutable) y pasos vigentes mezclados con históricos.
- ⬜ **Índices**: falta índice en `users.postal_code` (si se filtra por CP) y sobra `idx_app_config_key` (redundante con el `UNIQUE` de `key`).
- ⬜ **`app_config.value` es JSONB pero se guardan strings** → casi todo el mundo hace `String(v).replace(/^"|"$/g,'')` a mano en 3 sitios (doble codificación, origen de bugs).

**Frontend (`src/`)**
- ⬜ **Partir `NuevaPage.tsx` (3.234 líneas) y `AdminPage.tsx` (3.193)** = 44 % de `src/`. La home además se carga eager y tiene 27 `useState` con un reloj que la re-renderiza cada minuto.
- ⬜ **Tests donde más falta**: `useAlertDynamics` (caducidad de alertas, lógica pura), `AuthContext` (login/Google/reset), `UnsubscribePage` (baja de cuenta), `NuevaPage` y `services/aemet.ts`. Hoy: 116 tests, 15 ficheros, ninguno sobre esas piezas.
- ⬜ **Duplicación**: etiquetas de severidad copiadas **5 veces** en vez de `theme/severity.ts`; **5 formas** de formatear fechas; reloj `now` duplicado en `NuevaPage:155` (ya existe `useNow`); `err instanceof Error ? ...` **17 veces** en `AdminPage`; `extractFnError` solo vive en `admin/helpers.ts`.
- ⬜ **Sin `React.memo`** en ningún sitio: cada `AlertCard` tiene su propio intervalo de 1 minuto (N tarjetas → N relojes).
- ⬜ **5 exports muertos**: `formatRemaining`, `validateEmail`, `sevRank`, `PHENOMENA_KEYWORDS`, `SEVERITY_HEX`.

**Dependencias y robustez**
- ⬜ **`nodemailer ^8` en el Worker: 9 avisos de seguridad (4 críticos)** → subir a v10 o migrar al envío con **`resend`** (ya instalado, 1 uso) y quitarse nodemailer de encima.
- ⬜ **`npm audit fix`** en la raíz (32 avisos, casi todos de desarrollo) y en `worker/`.
- ⬜ **Dependencias muertas del Worker**: `crypto-js`, `oauth-1.0a`, `nodemailer-smtp-transport` → **0 imports** (la firma OAuth se hace ya con Web Crypto).
- ⬜ **`tsconfig`**: falta `noUncheckedIndexedAccess` y `exactOptionalPropertyTypes` (los dos últimos grados de rigurosidad).

---

## Cómo usar este archivo

1. Mueve un ítem a `🔄 En curso` cuando empieces.
2. Mueve a `✅ Hecho` y anótalo en [CHANGELOG.md](CHANGELOG.md) al terminar.
3. Revisa las prioridades en cada release.
4. Añade "Deuda técnica" en cuanto detectes algo pendiente.
