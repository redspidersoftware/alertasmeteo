# Changelog — MeteoAlerta

Todos los cambios notables de este proyecto se documentan en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-1.1.0/) y el proyecto sigue [Semantic Versioning](https://semver.org/lang/es/).

## [Sin publicar]

### Añadido
- **Inventario de zonas AEMET sin CP**: nueva tarjeta **"Zonas AEMET sin ningún CP"** en la pestaña Códigos Postales que detecta *proactivamente* las zonas que AEMET menciona (alertas activas y archivadas, hasta 500 de cada tipo) pero que no tienen ningún código postal, exista o no alerta vigente: helper puro `gapZones` (9 tests), tabla con búsqueda, paginación y orden, chips de resumen, botón **Reanalizar**, acciones **"Mapear CP"** (alta con el modal existente) y **"Ver alertas"** (filtra la pestaña Alertas por zona), aviso informativo de zonas huérfanas con `orphanZones` (antes sin uso en pantallas) y **toast ámbar de "zonas nuevas sin CP"** con snapshot en `localStorage` (la primera vez se siembra sin avisar). El Panel mantiene el inventario fresco con su auto-refresh, así que el aviso salta aunque no estés en Códigos. Añadido el tipo de aviso `warn` a los toasts del panel.
- **Manual de usuario del panel de administrador**: nuevo [MANUAL_ADMIN.md](MANUAL_ADMIN.md) — acceso y sesión (errores de login, token de 12 h y aviso a las 11 h), cabecera (buscador global, auto-refresco, cachés), las 8 pestañas con todas sus acciones, estado del CI y tests del Worker, flujos paso a paso (enviar un email de prueba, importar CP por CSV, qué hacer si el token caduca, verificar el CI, probar un servicio) y tabla de solución de problemas. Enlazado desde ADMIN.md y README.md e **integrado en el propio panel**: botón "Manual" en la cabecera y enlace "Ver el manual" en la pantalla de login abren un visor superpuesto que renderiza el mismo `MANUAL_ADMIN.md` (fuente única, incrustado en el bundle con `marked`; los enlaces a otros documentos del repo abren en GitHub).
- **Recuperación de contraseña**: "¿Olvidaste tu contraseña?" abre un formulario inline que envía el enlace de restablecimiento (Supabase `resetPasswordForEmail` con fallback al Worker) y, al abrir el enlace, se muestra una pantalla para fijar la nueva contraseña (`PASSWORD_RECOVERY` en `AuthContext`).
- **Baja de cuenta desde Ajustes**: entrada "Darse de baja / Eliminar cuenta" que enlaza a `/unsubscribe` con aviso de irreversibilidad.
- **Filtrado real de alertas por preferencias**: `src/services/alertFilter.ts` aplica los toggles de severidad y fenómeno de Ajustes a la lista de alertas (antes se guardaban en BD pero no filtraban nada). Reglas seguras: severidad `unknown` y eventos no clasificables nunca se ocultan; listas vacías = sin filtro. 10 tests.
- **Estado del CI en el panel admin**: nueva tarjeta "Integración Continua" en la pestaña Tests que muestra el último resultado de GitHub Actions (lint, test, build) con sus pasos, historial de ejecuciones y enlace a GitHub. Usa la API pública sin token (caché de 5 min en sessionStorage) — la suite de Vitest en sí solo puede ejecutarse en local/CI (`npm test`).
- **CI en GitHub Actions** (`.github/workflows/ci.yml`): lint + test + build en cada push/PR.
- **Worker de Cloudflare dentro del repo** (`worker/`): el código del Worker (`src/index.ts` + las 6 páginas en `src/pages/`, `wrangler.toml`, `package.json` y lock) se trae byte a byte desde `C:\Users\ochen\Documents\telegramMensaje\aemet-supabase-service` para versionarlo con git; `.dev.vars` (secrets locales) queda cubierto por un `worker/.gitignore` nuevo. `worker/` se excluye del lint de la raíz (deps y globals propias de Cloudflare Workers) y se valida con `npm run check` (`wrangler deploy --dry-run`, bundle idéntico al desplegado: 1181 KiB). Nuevos scripts: `npm run dev|check|deploy|tail`. *El mismo día se **eliminó** la carpeta antigua `C:\Users\ochen\Documents\telegramMensaje` (4.080 ficheros, 187 MB) para no tener dos copias: se rescataron a `supabase/legacy/` los 4 SQL de esquema (`app_config`, `notification_logs` y sus migraciones, que no estaban en `supabase_schema.sql`) y a `worker/scripts/` el script del webhook de Telegram; el resto (logs, PNGs, scripts de parcheo) era basura histórica. Copia de seguridad previa en `%TEMP%\opencode\telegramMensaje-worker-antiguo.zip`.*
- Entradas de documentación: README en español con índice completo.
- **Suite de tests ampliada** de 16 a 116 tests (15 archivos): helpers del panel admin (`parseV`, `fmtDT`, `rel`, `extractFnError`, zonas AEMET, brechas `gapZones`…), tema de severidad, hooks (`useDarkMode`, `useModalFocus`), componentes (`EmptyState`, `Skeleton`, `AnimatedCount`, `ErrorBoundary`, visor del manual), enrutado (`App.test.tsx`) y filtrado de alertas (`alertFilter.test.ts`). `src/test/setup.ts` limpia el DOM y localStorage entre tests.

### Corregido
- **EULA unificada con los Términos de Servicio** (último hallazgo crítico de la revisión del user flow): fecha común 18-dic-2026 en ambos documentos (antes 24-feb vs 23-jun), título del EULA alineado a "Licencia de Usuario Final (EULA)", §2 describe los canales reales (email, push y bot `@alertasMeteoBot` — se eliminó WhatsApp, que no existe), §3 refleja el registro real (nombre, email, código postal y contraseña; el teléfono ya no es obligatorio y la vinculación con Telegram es opcional) y §8 alineado con ToS §6 (aviso de cambios con 15 días de antelación).
- **Los 9 hallazgos Altos de la revisión del user flow**:
  - *Parpadeo del login*: `AuthContext` expone `initializing` (espera a `getSession` + perfil) y la app muestra un splash mientras se restaura la sesión.
  - *Deep-links con 0 alertas*: `?alert=`/`?tab=` se procesan y limpian aunque la lista esté vacía o la carga haya fallado.
  - *"Tu zona" filtra de verdad*: botón **"Mi zona"** en la lista con estado vacío propio; la query de `postal_code_mapping` maneja carga y error.
  - *Offline global*: hook `useOnlineStatus`, banner "Sin conexión a internet" y guardas en login, registro, recuperación de contraseña, guardar ajustes y push.
  - *Push*: `usePushNotifications` expone `error` visible en Ajustes, comprueba la red y reasocia la suscripción al usuario actual al cambiar de cuenta.
  - *Admin: tests*: `invoke()` conserva `data.text` del Worker (máx. 2000 car.) en vez del genérico "Error en la API".
  - *Admin: peticiones duplicadas*: guardas de carga en curso en los 8 loaders; el buscador global lanza una sola `loadWeather`; el mapa no re-descarga las 38 páginas de CP si ya están en memoria.
  - *Admin: logout*: limpia además `meteoalerta-ci-status`, los selects de tests (`reset()`), filtros, búsquedas y paginación.
  - *Admin: caducidad*: `loaded` pasó de `Set` a `Map` con TTL (5 min; CP 10 min) y el auto-refresco se salta si hay una carga en curso.
- **Los 10 hallazgos Medios de la revisión del user flow** (25/26 resueltos en total; solo queda aplazado el i18n):
  - *Perfil con datos falsos*: sin "Carlos Rodríguez" ni "Suscripción Premium" de reserva (se muestra el nombre/email real) y sin badge de editar avatar sin acción.
  - *Teléfono inexistente*: ToS §3, ToS §5 y la Política de Privacidad ya no mencionan teléfono (el campo no existe en la app).
  - *Links de compartir hardcodeados*: compartir por WhatsApp/Telegram/copy usa `window.location.origin` en vez del dominio de Vercel.
  - *Emails de contacto*: el formulario de contacto ya no incluye el enlace "Darse de baja y eliminar mi cuenta" (iban al buzón de soporte).
  - *Admin: popup de X bloqueado*: la ventana se abre síncronamente antes del `await` (con texto de copia como fallback).
  - *Admin: cron sin confirmación*: el tile de servicios y la TestCard "Ejecutar Cron" piden confirmación antes de procesar alertas reales.
  - *Admin: auditoría con carrera*: `logAudit` se serializa (dos acciones seguidas ya no se pisan) y la importación CSV de CP queda auditada.
  - *Admin: spinner eterno*: `invoke()` tiene timeout de 30 s con mensaje legible.
  - *Admin: errores solo toast*: Alertas, Notificaciones, Mapa y Configuración muestran el error en línea con botón **Reintentar**; Config no pinta valores por defecto como si fueran reales si la carga falló.
  - *Admin: Tests sin estados*: `loadWorkerData` expone carga y error con reintento; *borrado de usuario*: `admin-api` borra primero `auth.users` y reporta `warning` si falla el perfil público (redesplegado).
- **Código muerto eliminado**: `AlertFilter.tsx`, `public/sw-push.js` (el SW real es `src/sw.ts`), `validatePhone` (y sus 2 tests → 105 en total) y las claves i18n huérfanas `form.eula*`.
- **Mensajes de error de login engañosos**: `AuthContext.login()` devolvía `false` para cualquier error → "Credenciales incorrectas" también con `Email not confirmed`. Ahora devuelve el mensaje real (confirmación de correo, credenciales, rate-limit). El login del admin usa `extractFnError` y muestra el motivo real de la Edge Function en vez de "Edge Function returned a non-2xx status code".
- **Spinner infinito en la pestaña Info**: si la Predicción Nacional no cargaba (`getNationalPrediction()` → `null`) el mensaje "Cargando datos oficiales AEMET…" no desaparecía nunca. Ahora hay estado de error con botón **Reintentar**.
- **`window.alert()` nativo**: guardado de ajustes y "enlace copiado" usan ahora feedback inline en la UI.
- **Links rotos de la EULA**: la ruta `/eula` no tenía ningún enlace; ahora se accede desde el footer de login y desde el modal de Términos.
- **`severityHex('constructor')` devolvía `Object` en vez del color `unknown`**: se usaba el operador `in` (que también mira el prototipo) → sustituido por `Object.hasOwn`.
- **Política RLS insegura eliminada**: se retira `Allow all auth users to read all profiles` (cualquier usuario autenticado leía todos los perfiles) de `supabase_schema.sql`. El admin nunca dependió de ella (usa `admin-api` con Service Role). *Migración pendiente en Supabase: `drop policy if exists "Allow all auth users to read all profiles" on public.users;`*
- Código muerto relacionado: eliminadas `getUsers()` y `verifyUser()` de `userService.ts` (listaban/buscaban usuarios arbitrarios desde el cliente).
- **Resumen diario del Worker marcado como enviado aunque fallara** (Worker v`0de81def`): `sendDailySummary()` devolvía `{ success }` pero el caller lo ignoraba y escribía `last_daily_summary_date` igual → si el SMTP de Gmail fallaba a las 22 h, **el informe no se reintentaba hasta el día siguiente**. Ahora solo se escribe el flag si el envío tuvo éxito, el fallo pasa por el contador de avisos (`daily_summary_fail_count`) y el siguiente cron (cada 5 min) vuelve a intentarlo.
- **Los 5 puntos de seguridad de la auditoría del Worker +1 hallazgo nuevo** (Worker v`cbfaeab8`):
  - *Login sin límite de intentos*: contador persistente en `app_config` por **usuario** (5 fallos → 15 min de bloqueo) y por **IP** (20 → 15 min), respuesta **429** con `Retry-After`, retardo de 400 ms en cada fallo y reset al acertar; usuario y contraseña se comparan en **tiempo constante** y dos cadenas vacías ya no validan el login.
  - *Contraseña del dashboard en claro*: `dashboard_pass` se guarda ahora como `hmac-sha256$<salt>$<hash>` (HMAC con `SESSION_SECRET` + salt de 16 bytes) con **auto-migración en el primer login correcto**. Se descartó bcrypt/PBKDF2 por el límite de CPU por request de Workers (60 000 iteraciones ≈ 29 ms > 10 ms del plan gratuito).
  - *Token de sesión eterno*: formato nuevo `firma.iat.exp` con caducidad de **12 h** (la cookie `Max-Age` ahora coincide) y **logout que revoca todas las sesiones** abiertas (`dashboard_session_not_before`); los tokens antiguos se rechazan y las Edge Functions renuevan su cookie solas.
  - *`SESSION_SECRET` con valor por defecto*: eliminado el fallback `'default-secret-change-me'`; `requireSessionSecret()` falla con un mensaje claro si falta el secret, solo en login/verificación (las rutas públicas no se ven afectadas).
  - *CORS `*`*: **lista blanca** de orígenes (`alertasmeteo.vercel.app`, `www`, el propio Worker y `localhost:5173`, ampliable con `CORS_ORIGINS`); el wrapper `fetch` borra cualquier `Access-Control-Allow-Origin` heredado de los handlers y solo lo reinserta si el origen está permitido, con `Vary: Origin` siempre. Verificado en producción: orígenes atacantes → sin cabecera.
  - *Extra encontrado al revisar*: `/test-cron`, `/test-notify-only`, `/test-summary` y `/test-telegram-summary` estaban **exentas de sesión** → cualquiera podía lanzar el cron real (procesa alertas y notifica a usuarios) o enviar el resumen al canal de Telegram. El panel pasa por el proxy autenticado `admin-worker`, así que ahora exigen sesión como el resto.
  - 🔴 ***Hallazgo crítico nuevo, pendiente de SQL***: la clave **anónima** (pública, va en el bundle del frontend) podía **leer, actualizar y borrar** las 16 filas de `app_config`, incluidas `dashboard_pass` **en claro** y `admin_audit_log` → cualquiera podía leer la contraseña del panel, cambiarla por la suya y entrar. Verificado contra producción (lectura, `PATCH` y `DELETE` respondieron 204). El frontend no usa esa tabla; el Worker y las Edge Functions usan Service Role. **Arreglo: pegar en el SQL Editor de Supabase** `alter table public.app_config enable row level security; revoke all on table public.app_config from anon, authenticated;` (documentado en `supabase_schema.sql` punto 7 y en ROADMAP).
- **El cron de alertas no procesaba nada (`AEMET API error: Unauthorized`)**: el Worker tenía un valor antiguo/incorrecto en el secret `AEMET_API_KEY`, mientras que la key real respondía HTTP 200 en los dos endpoints que usa el Worker. Secret actualizado con la key válida y comprobado en el siguiente ciclo automático (15:15 UTC): el contador de fallos consecutivos se reseteó **2 → 0** solo, sin llegar al aviso por Telegram.
- **Tooling del Worker: `tsconfig`, lint, tests y CI** (5.º ítem de *Mantenimiento y estructura*): `worker/` estrena **`tsconfig.json`** (`strict` + `noImplicitAny: false` — la deuda de `any` queda visible sin inundar, y `useUnknownInCatchVariables: false` para los `catch`), **ESLint flat** (`eslint.config.mjs` con `typescript-eslint`, `npm run lint`) y **vitest** con **21 tests** (`npm test`: auth/sesiones, severidad y links de baja). Nuevo **job `worker` en el CI** (`.github/workflows/ci.yml`): `npm ci` → lint → typecheck → test → `wrangler deploy --dry-run` con caché del lockfile. Scripts nuevos: `typecheck`, `lint`, `test`.
- **Links de baja con caducidad de 90 días** (4.º ítem de *Mantenimiento y estructura*): `buildUnsubscribeUrl(email, env)` de `emails.ts` firma `HMAC-SHA256(UNSUBSCRIBE_SECRET, "email|exp")` → `/unsubscribe?email=…&token=<hex>.<exp>` en **todos** los correos del Worker (antes: `HMAC(email)` válido para siempre). El secret `UNSUBSCRIBE_SECRET` está puesto en Worker (`wrangler secret put`) y Supabase (`supabase secrets set`); `send-confirmation` genera el formato nuevo y `direct-unsubscribe` lo verifica: **sin caducidad → 401** (probado en producción: válido → 200, caducado → 401). Los tokens antiguos se siguen aceptando por compatibilidad con los correos ya enviados.
- **Los 6 ítems pendientes de «Deuda técnica conocida»** (ROADMAP):
  - *Claves con fallback*: `src/lib/supabase.ts` ya no trae la URL y la clave anónima hardcodeadas. Si faltan `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY`, **`vite build` falla a propósito** en `vite.config.ts` (Vercel conserva el último deployment bueno en vez de publicar un bundle roto) y en arranque de dev se lanza un error claro; los tests usan un cliente dummy (`MODE=test`). En CI los valores públicos van en el paso `build`.
  - *`dist/` versionado*: verificado — `git ls-files dist` → 0 ficheros trackeados.
  - *Firma HMAC comparada con `===`*: `admin-api` y `admin-worker` verifican la firma del token con **comparación a tiempo constante** (mismo helper que `admin-auth`).
  - *Login admin sin rate-limit*: `admin-auth` pasa de un delay fijo de 500 ms a **contador persistente en `app_config`** — 5 fallos en 15 min → **bloqueo de 15 min** con cabecera `Retry-After` y reset al acertar — y su CORS `*` se sustituye por **lista blanca** (app publicada, localhost y `CORS_ORIGINS`), igual que `admin-api`, `admin-worker` y `delete-user`.
  - *Token sin revocación*: **"Salir" del panel ahora invalida el token en el servidor** — `logout()` llama a `admin-auth` con `action:'logout'`, que escribe `admin_token_not_before` en `app_config`, y `admin-api`/`admin-worker` rechazan los tokens emitidos antes de esa fecha (caché de 30 s por isolado; la caducidad de 12 h sigue vigente como red de seguridad).
  - *Borrado de usuario sin protección ni log*: `delete-user` añade **rate-limit por IP** (10 fallos en 10 min → bloqueo de 15 min con `Retry-After`, IP guardada como hash SHA-256) y **cada intento queda en el registro de auditoría del panel** (`admin_audit_log`: rechazos, bloqueos, éxitos y fallos de borrado).

### Cambiado
- **Robustez del Worker de Cloudflare** (5 ítems de la auditoría, desplegado v`0de81def`): **lock anti-solape con TTL de 10 min** para el cron de alertas (`runAlertsCheck` reclama el lock antes de trabajar y lo libera en `finally`; `last_alerts_check_time` se marca al inicio), **aviso automático de fallos del cron** (contador de fallos consecutivos por tarea — `alerts_check_fail_count`, `daily_forecast_fail_count`, `daily_summary_fail_count`, `twitter_fail_count` —, reset al recuperarse; a los 3 fallos seguidos avisa por Telegram con fallback a email y después cada 12; si Supabase no responde, avisa en el primer fallo — `handleAlerts` ahora relanza el error en vez de tragarlo) y **logs estructurados** (`log.info/warn/error(scope, msg, ctx)` → una línea JSON por evento, aplicado a todo el flujo del cron; además **todos los `console.*` existentes se envuelven automáticamente** al arrancar y salen como JSON con `scope` extraído del prefijo `[Tag]`, con la consola original captura antes para evitar bucles).
- `ROADMAP.md`: nueva sección **«Worker de Cloudflare — auditoría y mejoras»** con la auditoría completa del Worker (16 ítems): seguridad (fallback de `SESSION_SECRET`, token de sesión eterno, login sin rate-limit, contraseña en claro, CORS `*`), robustez (✅ lock del cron, ✅ aviso de fallos, ✅ logs estructurados, ✅ resumen diario, ✅ Twitter) y mantenimiento (archivo único de 4.500 líneas, sin git/tests/lint, transportes de correo duplicados, `: any`).
- **Twitter del cron con aviso de fallos** (Worker v`0de81def`): si el webhook de Make.com y la API de X fallan, el fallo se registra en `twitter_fail_count` y dispara el aviso a los 3 intentos seguidos (solo se cuenta si hay canal configurado); `last_twitter_sent_id` se sigue escribiendo solo al publicar, así que la siguiente hora de emisión reintenta automáticamente.
- **`from` de todos los correos unificado** (Worker v`5a99690b`): los 5 correos que salían de `"MeteoAlerta España"` ahora salen de `"MeteoAlerta"`, igual que los de `send-confirmation`, junto con la firma de texto (`© 2026 MeteoAlerta.`). El título de los mensajes de Telegram no es un correo y no se toca.
- **HTML del panel sacado de `index.ts` a módulos** (Worker v`5a99690b`): las 6 páginas del panel (Códigos Postales, Usuarios, Alertas Activas, Registro de Notificaciones, Panel de Control y Acceso) pasan a `src/pages/*.ts` con cabecera explicativa; `index.ts` baja de **5.411 a 3.679 líneas** (272 KB → 184 KB). Se usan módulos TS en vez de `?raw` porque Wrangler/esbuild no permite configurar loaders. Verificado con el bundle (las 6 páginas presentes, `</html>` ×6) y con `/login` sirviendo el HTML completo en producción.
- **Diseño moderno de TODOS los correos**: los 3 correos de `send-confirmation` (prueba SMTP, formulario de contacto y preferencias actualizadas) comparten ahora una plantilla HTML responsive rediseñada con identidad MeteoAlerta — cabecera con degradado `#003f87 → #2563eb` y logo ⛅, tarjeta con sombra y esquinas redondeadas, tipografía del sistema, **chips de color para niveles de gravedad y tipos de aviso** (rojo/naranja/amarillo/verde), fila de resumen diario como píldora activada/desactivada, botón "Abrir MeteoAlerta", footer con enlace a la app y baja (solo donde corresponde: nunca en el correo de contacto) y media queries para móvil. Estilos críticos en línea (compatibilidad con clientes de correo) + `<style>` sólo para el responsive; el `from` ahora es `"MeteoAlerta"` y el nombre del saludo va escapado. Desplegada: `supabase functions deploy send-confirmation`.
- **Mismo diseño en los correos del Worker de Cloudflare** (`telegramMensaje/aemet-supabase-service/src/index.ts`, desplegado con `npx wrangler deploy`): helpers compartidos `maPage`/`maPill`/`maButton`/`maEscape` y rediseño de **alertas a usuarios** (tarjeta por aviso con chip de nivel Rojo/Naranja/Amarillo, zona/horarios, descripción e instrucciones, y footer de baja que antes solo iba en el texto plano), **recuperar contraseña** (icono en círculo degradado y aviso ámbar), **informe diario** (tiles de estadísticas en tabla —antes `display:flex`, que Outlook ignora— y lista de altas escapada) y **mapa por email** (chips de leyenda y botón CTA). Bundle validado con `wrangler deploy --dry-run` antes del deploy.
- Corregida la referencia a `/health` en TROUBLESHOOTING.md: esa ruta no existe en el Worker; cualquier URL sin sesión devuelve su pantalla de login (sirve para comprobar que está vivo), y se documenta la ubicación local del Worker y su redespliegue.
- **Enrutado migrado a `react-router-dom`**: rutas declarativas (`/`, `/nueva` OAuth, `/eula`, `/unsubscribe`, `/admin`), 404 → redirect a `/` (antes cualquier URL mostraba la home), `<Link>` sin recarga en "Volver a la app", scroll-to-top al cambiar de ruta y `useSearchParams` para los deep-links `?alert=`/`?tab=` de las notificaciones push. Arreglados los links rotos `href="#"` de términos/política en el registro (ahora abren los modales).
- **Documentación consolidada**: `VERCEL_FIX.md`, `VERCEL_ENV_FIX.md` y `SUPABASE_FIX.md` unificados en `TROUBLESHOOTING.md`; actualizados los enlaces de README y ENVIRONMENT.
- `ROADMAP.md`: marcados como hechos README en español, CI y la revisión de RLS.
- **`index.ts` del Worker extruido a 10 módulos** (1.er ítem de *Mantenimiento y estructura*): la lógica pasa a `src/auth.ts` (CORS, sesiones, contraseñas, rate-limit), `emails.ts` (transportador + plantillas `ma*` + link de baja), `notifications.ts` (Telegram/email agrupado/push), `severity.ts`, `maps.ts` (mapa AEMET, polilínea, fetch con reintentos), `config.ts` (`cfgGet/cfgSet` + lock/contadores), `log.ts`, `env.ts`, `types.ts` (entidades compartidas: `AlertRow`, `NotificationLogRow`, `PushSubRow`, cuerpos de petición…) y `pages/`. **`index.ts` baja de 3.679 a ~2.400 líneas** (era 5.411 antes del HTML). Extracción por capas acíclicas validada con `tsc --noEmit` en cada paso.
- **Los 6 `nodemailer.createTransport` unificados en `getMailTransport(env)`** (3.er ítem): 5 idénticos (`service:'gmail'`) + 1 con `host`/`puerto` a mano → un solo transportador con `connectionTimeout`/`socketTimeout` de 15 s compartidos (antes solo los tenía el de Gmail con host explícito). El import de `nodemailer` desaparece de `index.ts`.
- **0 `: any` explícitos en el Worker** (4.º ítem; antes ~71): entidades tipadas en `types.ts`, `catch (x: any)` → `catch (x)`, cuerpos de petición con tipos mínimos (`EmailBody`, `LoginBody`, `TelegramUpdate`…), `supabase: SupabaseRT` y `ctx: WorkerCtx`. Además los **~13 mapas de severidad/emoji/color duplicados** se unifican en `severity.ts` (`SEVERITY_LABEL/EMOJI/COLOR/RANK/…` + helpers `severityLabel()`, `severityEmoji()`, `compareSeverityDesc()`), y se borra código muerto: `sendPushNotifications` (sin llamadas), 2 bloques `payload`/`pushSubscription` duplicados, `REGION_COORDS` + `getApproximateCoord` y el `textBody` no usado → `index.ts`: 2.527 → **2.392 líneas**. `npm run lint`: **0 errores / 0 warnings** (antes 120).

---

## [3.0.6] — actual

Versión actual en producción (`package.json`).

### Añadido
- **Panel de administración completo** en `/admin` con 8 pestañas: panel, alertas, notificaciones, usuarios, códigos postales, mapa de alertas, configuración y tests.
- Refactor del admin en módulos (`src/components/admin/`): tipos, helpers, design system, tablas ordenables/paginadas, preview de destinatarios, import/export CSV de códigos postales.
- Salud de cron, cobertura CP→zona, tendencias, ficha de usuario con drawer, buscador global y auditoría.
- Mapa interactivo de alertas activas por código postal en el admin (con edición de CP desde el mapa).
- Tarjetas de alertas dinámicas: cuenta atrás, barra de vigencia, badge "NUEVA", acordeón in-situ y animaciones de lista/detalle/tooltip.
- Rediseño visual con tokens semánticos, dark mode robusto, mapa oscuro y navegación con pill/badge.
- Selector de zona AEMET con todas las zonas disponibles y preselección en el modal de CP.
- Geocodificación de códigos postales vía Zippopotam con 5 workers en paralelo y cancelación en salida.
- Formularios de soporte conectados a la función de contacto con destino `SUPPORT_EMAIL` configurable.
- Email de contacto configurable desde el panel; literal Telegram en el mail de confirmación.
- Código postal en el formulario de alta (sustituye el CP hardcodeado).
- Sistema de diseño (`ui-card`, `ui-input`, `ui-label`, `ui-btn`), modo oscuro completo auditado, ajustes de móvil, accesibilidad de modales/navegación y estados de carga/offline en alertas.
- SEO (sitemap, robots, meta mejoradas) + compartir alertas + modo oscuro.
- Unificación de emails de contacto + link de baja directa con token HMAC en todos los correos.

### Corregido
- Conexiones, tests y sesión del worker en el admin; verificación de conectividad.
- Errores reales de las Edge Functions visibles en el admin (en vez del genérico "non-2xx"), cierre de sesión automática al caducar el token.
- Tiles de mapa sin API key: sustitución de CARTO (ahora requiere API key) por OSM claro y Esri Dark Gray Canvas con atribución correcta.
- Altura del sticky de pestañas del admin; cierre de sesión al caducar el token.
- Dominio correcto `alertasmeteo.vercel.app` en SEO, sitemap, robots y enlaces de compartir.
- Carga global de tipografía Hanken Grotesk + Material Symbols; parseo de fechas `dd/MM/yyyy`.
- Botón de "avisos activos" muestra la lista cuando hay varias alertas.
- Geocodificación de CP (zippopotam) con reintentos y caché.

### Cambiado
- `AdminPage` partido en módulos reutilizables (`admin/`).
- Design system del admin con tokens semánticos y tipografía mínima.
- Alertas leídas desde el endpoint del Worker en lugar de directamente de Supabase (evita RLS).
- Code splitting con chunks manuales (`react-vendor`, `motion`, `supabase`, `icons`) e imágenes en WebP.

---

## Referencias rápidas del historial

Los commits recientes que inspiraron estos cambios (formato `tipo(alcance)`):

- `fix(admin)`: conexiones, tests, sesión del worker y verificación de conectividad
- `feat(admin)`: refactor en módulos, preview de destinatarios, auto-refresh, tablas ordenables, donut de severidad, CSV
- `feat`: tarjetas dinámicas, redesign con tokens, zona AEMET desplegable, panel admin con salud de cron
- `fix`: tiles sin API key, dominio en SEO, fechas y tipografía

> **Nota**: al publicar una nueva versión, mueve el bloque de `[Sin publicar]` a una entrada nueva con fecha y actualiza la versión en `package.json`.
