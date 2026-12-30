# Hoja de ruta — MeteoAlerta

> Documento vivo de **pendientes priorizados y deuda técnica**. Lo que ya está hecho se registra en [CHANGELOG.md](CHANGELOG.md).
> Leyenda: `⬜ Pendiente` · `🔄 En curso` · `✅ Hecho` · `⏸️ Aplazado` · `P0` urgente · `P1` siguiente · `P2` medio plazo · `P3` largo plazo

**Última revisión**: 2026-12-30 · **Versión**: 3.1.0 (`package.json`)

## Estado actual

| Señal | Valor |
|---|---|
| Tests | **192/192** en 25 archivos (Vitest) + **63/63** del Worker en 8 archivos |
| Cobertura | **95,81 %** de líneas (`src/services` 99,48 %, `src/context` 88,17 %); umbral 60 % en CI |
| Lint / typecheck | **0 errores, 0 warnings** (frontend, Worker y Edge Functions) |
| Build | Chunk principal **203 KB** (57 KB gzip); precache PWA 1,28 MB |
| Auditoría de dependencias | Raíz (completa): **0** · Worker: **0** |
| Base de datos | `supabase/migrations/` **0001–0004 ejecutados y verificados** en producción (2026-12-28) |
| Producción | Frontend en Vercel (bundle `index-CaHR4cdW.js`) · 6 Edge Functions desplegadas (2026-12-30) · Worker desplegado el 2026-12-30 (versión `4b981617-5055-4ca6-98a1-d39163df78f9`) · CI en verde (`0f8d3a5`) |

### Cerrado en la revisión del 2026-12-30

- ✅ **TypeScript estricto en el Worker**: activados `noImplicitAny`, `noUncheckedIndexedAccess`, `useUnknownInCatchVariables` y `exactOptionalPropertyTypes` en `worker/tsconfig.json`; helper `errMsg()` (`worker/src/errors.ts`) para los `catch` desconocidos y accesos indexados saneados. `npm run typecheck` limpio (antes 77 errores).
- ✅ **Fechas unificadas en el Worker**: `worker/src/date.ts` como único módulo de formateo (servidor) y `worker/src/pages/clientDate.ts` (`PAGE_DATE_JS`) inyectado en los scripts de las páginas del panel; `worker/src/` sin ningún `toLocale*`/`Intl.DateTimeFormat` ad hoc fuera de esos dos módulos, y corregidas las 4 fechas sin `Europe/Madrid` (`daily.ts`, `senders.ts`, `pages/dashboard.ts`, `pages/users.ts`).
- ✅ **Páginas de diagnóstico retiradas**: eliminados `public/test.html` y `public/debug.html`; `TROUBLESHOOTING.md` actualizado para diagnosticar desde la consola del navegador.
- ✅ **Dependencia `resend` eliminada del Worker** (`package.json`, `package-lock.json` y `Env.RESEND_API_KEY`): `npm ls resend` vacío y `wrangler deploy --dry-run` OK.
- ✅ **Documentación de esquema**: `API.md`, `ARCHITECTURE.md`, `CONTRIBUTING.md`, `DEPLOYMENT.md`, `SECURITY.md`, `TROUBLESHOOTING.md` y `_shared/delete-account.ts` remiten a `supabase/migrations/`; eliminado `supabase_schema.sql` y `supabase/legacy/`.
- ✅ **Logger en el frontend**: `src/utils/logger.ts` (`debug`/`info` solo con `import.meta.env.DEV`; `warn`/`error` siempre) y migradas las llamadas `console.*` de `src/`; el bundle propio ya no contiene `console.log` (solo el interno de la librería de Supabase).
- ✅ **Supresiones de ESLint retiradas**: `useAdminState.ts` usa `gotoRef` para los efectos (sin `exhaustive-deps`); `AuthContext` separado en `AuthContext.tsx` + `auth-context.ts` (sin `react-refresh/only-export-components`). Solo queda el `no-explicit-any` documentado de `worker/src/config.ts`.
- ✅ **Tests del Worker ampliados**: `date.test.ts` (6), `errors.test.ts` (4), `routes.test.ts` (validación de `/api/*`, `/test-*` y auth), `cron.test.ts` (`cfgGet`/`cfgSet`, `recordCronResult` y lock de `runAlertsCheck`) y `notifications.test.ts` (deduplicación por fenómeno+zona, gravedad y preferencias de fenómenos con alias `visibilidad` → `nieblas`); total **63 tests en 8 archivos**.
- ✅ **Cobertura medida y exigida en CI**: `@vitest/coverage-v8` y bloque `coverage` en `vitest.config.ts` con umbral de 60 % de líneas para `src/services/**` y `src/context/**`; nuevo script `npm run test:coverage` y el job `ci` ejecuta `npm test -- --coverage`. Cobertura actual: **99,48 %** en `src/services` y **88,17 %** en `src/context` (**95,81 %** conjunto).
- ✅ **Tests nuevos de frontend**: `aemet.test.ts` (8), `cpGeocode.test.ts` (8), `userService.test.ts` ampliado (11), `UnsubscribePage.test.tsx` (6), `AlertCard.test.tsx` (4), `NuevaPage.test.tsx` (7) y `MapTab.test.tsx` (1); `alertFilter.test.ts` ampliado con `nieblas` y la migración de `visibilidad`; total 147 → **192 tests en 25 archivos**.
- ✅ **Mapa con todas las alertas de la BD** *(desplegado 2026-12-30)*: `MapTab` pasa a `MapView` la lista completa `alerts` en lugar de `filteredAlerts`, de modo que el mapa muestra todos los avisos vigentes de `weather_alerts` aunque las preferencias de Ajustes o «Mi zona» filtren la lista lateral. Test de regresión en `MapTab.test.tsx`.
- ✅ **«Nieblas» como fenómeno seleccionable** *(desplegado 2026-12-30)*: `PHENOMENA_OPTIONS` en `src/services/alertFilter.ts` es la fuente única para Ajustes (`SettingsTab`); se sustituye «visibilidad» por «nieblas» en `PHENOMENA_KEYWORDS`, se normaliza la preferencia antigua `visibilidad` → `nieblas` en frontend (`normalizePhenomenon`) y en el Worker (`matchesPreferredPhenomena`) para que coincida con «Aviso de nieblas…» en las notificaciones.
- ✅ **Edge Functions en CI**: nuevo job `edge-functions` con `deno lint` y `deno check` de las 6 funciones; `supabase/functions/deno.json` (lock desactivado, `nodeModulesDir: "auto"`, exclusiones de lint para imports URL) y tipo compartido `Admin` (`SupabaseClient`) en `_shared/config.ts` para eliminar los errores de tipos Deno.

### Cerrado en la revisión del 2026-12-29

- ✅ **Archivos gigantes partidos sin cambiar comportamiento**: `NuevaPage.tsx` (3.080 líneas) → `NuevaPage.tsx` + `components/nueva/*` + `useNuevaState` (511); `AdminPage.tsx` (3.105) → `AdminPage.tsx` (320) + `components/admin/*` + `useAdminState` (1.357, lógica) + 8 pestañas; `worker/src/index.ts` (2.222) → `index.ts` (280) + `routes/{auth,telegram,tests,api}.ts` + `alerts-check.ts`, `senders.ts`, `daily.ts`. Ningún componente `.tsx` supera 600 líneas (máx. 393).
- ✅ **Reloj compartido**: `NowContext` + `useSharedNow` en `hooks/useAlertDynamics.ts`; `NuevaPage` publica su `now` y `AlertCard`/`MapView` lo consumen (un solo intervalo para toda la lista).
- ✅ **Fechas y severidad sin duplicar**: formatos y parseo en `src/utils/date.ts` (los helpers de `admin` los reexportan); etiquetas en `src/theme/severity.ts` (`severityKey`, `severityRank`, `severityLabel`, `severityShortLabel`, `severityName`, `severityCard`). `extractFnError` se queda en `admin/helpers.ts` porque solo lo usa el panel.
- ✅ **TypeScript estricto**: activados `noUncheckedIndexedAccess` y `exactOptionalPropertyTypes` con `tsc -b` limpio.
- ✅ **Presupuesto de rendimiento**: `npm run budget` (`scripts/check-budget.mjs`) falla si el chunk principal > 350 KB o el precache > 1,5 MB; ejecutado en CI.
- ✅ Tests nuevos: `utils/date.test.ts` (9), `context/nowContext.test.tsx` (2) y helpers de severidad ampliados; total 129 → **147** en 19 archivos.

### Cerrado en la revisión del 2026-12-28

- ✅ Eliminado `Landing3D` y la dependencia `three` (el bundle principal baja de 738 KB a 200 KB; desaparece el warning de lint).
- ✅ Migraciones `0001`–`0004` ejecutadas y verificadas; `0001` corregido contra el esquema real; `app_config.value` ya es `text` y sin comillas (25 filas).
- ✅ `npm audit fix` en raíz y Worker; dependencias muertas del Worker eliminadas (`crypto-js`, `oauth-1.0a`, `nodemailer-smtp-transport`); `nodemailer` subido a 11.4.1.
- ✅ CI reforzado: concurrencia, permisos, timeouts, lint con `--max-warnings=0`, auditoría de dependencias y check del bundle del Worker.
- ✅ Refactors: `errMsg()` único para los 17 `instanceof Error` de `AdminPage`, `AlertCard` con `React.memo`, reloj de `NuevaPage` con `useNow`, `validateEmail` y `formatRemaining` fuera de la API pública.
- ✅ Tests nuevos: `useAlertDynamics` (7) y `AuthContext` (8); total 116 → 129.
- ✅ README reescrito priorizando esta hoja de ruta y corrigiendo afirmaciones obsoletas (bilingüe, AEMET directo, Node 22, migraciones); `supabase/.temp/` añadido a `.gitignore`.

El detalle de los cierres anteriores (revisión del user flow del 17-dic y revisión integral del 22-dic: seguridad de BD/Edge/Worker, tokens HMAC, rate-limit, correos, etc.) está en [CHANGELOG.md](CHANGELOG.md).

---

## Pendientes priorizados

### P0 — Hacer ya (operación y verificación)

- ✅ **Desplegar el Worker** *(hecho 2026-12-28, versión `3927574d`)*: incluye el fix de `/test-telegram-summary` (`alerts` → `weather_alerts`), la subida de `nodemailer` y la limpieza de dependencias. `wrangler deploy` OK; `/api/alerts` y `/api/national-prediction` responden 200 en producción. *Queda como verificación manual*: la TestCard «Resumen Telegram» en el panel.
- ⬜ **Smoke test del panel tras `0004`** en producción: abrir Configuración, guardar un valor y releerlo (verifica que el Worker y las Edge Functions siguen leyendo `app_config.value` como `text`). *Criterio*: guardar/cancelar sin error y valor visible sin comillas.
- ⬜ **`/api/national-prediction` devuelve 502 `AEMET API error: Unauthorized`** (detectado el 2026-12-30 tras el despliegue): `/api/alerts` responde 200 con avisos, pero la descarga de la predicción nacional recibe 401 de AEMET. Revisar la `AEMET_API_KEY` del Worker, el cupo o el endpoint `prediccion/nacional/hoy`. *Criterio*: el endpoint responde 200 con el texto de predicción.
- ✅ **Migraciones SQL 0001–0004** *(hecho 2026-12-28; ver [supabase/migrations/README.md](supabase/migrations/README.md))*.

### P1 — Siguiente iteración (calidad y estructura)

- ✅ **Partir `NuevaPage.tsx` y `AdminPage.tsx` + `worker/src/index.ts`** *(hecho 2026-12-29)*: extraídos por pestaña/subcomponentes y hooks sin cambiar comportamiento. *Criterio*: ningún archivo de componente > 600 líneas; build y tests verdes.
- ✅ **Un reloj compartido para las tarjetas** *(hecho 2026-12-29)*: `NowContext` + `useSharedNow`; `AlertCard` y `MapView` leen el instante de `NuevaPage` (un solo intervalo).
- ✅ **Tests donde falta cobertura** *(hecho 2026-12-30)*: nuevos tests de `UnsubscribePage`, `NuevaPage`, `AlertCard`, `services/aemet.ts`, `services/cpGeocode.ts` y `userService.ts`; ✅ `useAlertDynamics`/`AuthContext` (2026-12-28), ✅ `utils/date.ts`/`useSharedNow`/severidad (2026-12-29). *Criterio cumplido*: cobertura de líneas ≥ 60 % en `src/services` y `src/context`, medida con `@vitest/coverage-v8` y exigida en CI.
- ✅ **Duplicación restante** *(hecho 2026-12-29)*: etiquetas de severidad en `theme/severity.ts`, fechas en `utils/date.ts` (reexportadas por `admin/helpers.ts`), `extractFnError` se queda en `admin/helpers.ts` porque no tiene otros consumidores. *Criterio*: una sola fuente por helper y tests existentes sin cambios.
- ✅ **Rigor de TypeScript (frontend)** *(hecho 2026-12-29)*: `noUncheckedIndexedAccess` y `exactOptionalPropertyTypes` activados con `tsc -b` limpio. ✅ El Worker también quedó estricto el 2026-12-30 (ver arriba).
- ✅ **Avisos de dependencias de desarrollo (raíz)** *(hecho y desplegado 2026-12-30)*: `npm audit fix` actualizó `typescript-eslint` (8.55.0 → 8.79.0), `minimatch`, `brace-expansion` y `semver`; override `workbox-build.glob` → `glob@^15.0.20` para eliminar los avisos restantes sin degradar `vite-plugin-pwa`. `npm audit` → **0 vulnerabilidades** (antes 12: 1 alta y 11 moderadas). *Criterio cumplido*: audit de dev en 0 con build PWA, tests y lint verdes.
- ✅ **Presupuesto de rendimiento en CI** *(hecho 2026-12-29)*: `scripts/check-budget.mjs` + `npm run budget` en `.github/workflows/ci.yml` (chunk principal ≤ 350 KB, precache ≤ 1,5 MB).

### P2 — Medio plazo (producto y deuda)

- ✅ **TypeScript estricto en el Worker** *(hecho 2026-12-30)*: activados `noImplicitAny`, `noUncheckedIndexedAccess`, `useUnknownInCatchVariables` y `exactOptionalPropertyTypes`; `npm run typecheck` limpio.
- ✅ **Unificar fechas en el Worker** *(hecho 2026-12-30)*: `worker/src/date.ts` (servidor) y `worker/src/pages/clientDate.ts` (scripts de páginas) concentran todos los formatos en `Europe/Madrid`; cero formateos ad hoc y corregidas las 4 fechas sin zona horaria.
- ✅ **Limpiar páginas de diagnóstico en producción** *(hecho 2026-12-30)*: eliminados `public/test.html` y `public/debug.html`; `TROUBLESHOOTING.md` actualizado.
- ✅ **CI para Edge Functions** *(hecho 2026-12-30)*: job `edge-functions` con `deno lint` y `deno check` de las 6 funciones, `supabase/functions/deno.json` y tipo compartido `Admin`; CI valida `supabase/functions/` en cada push/PR. Los tests propios de `_shared/` siguen como ítem P2 aparte.
- ✅ **Medir cobertura de tests en CI** *(hecho 2026-12-30)*: `@vitest/coverage-v8`, configuración en `vitest.config.ts` con umbral ≥ 60 % de líneas en `src/services/**` y `src/context/**`, script `npm run test:coverage` y paso `npm test -- --coverage` en `.github/workflows/ci.yml`.
- ⬜ **Gestión de incidencias meteorológicas**: historial y evolución de alertas por zona.
- ⬜ **Suscripción por zona/código postal**: avisos de zonas distintas a la del usuario.
- ⬜ **Emails transaccionales**: bienvenida, resumen diario, alertas relevantes (base en `send-confirmation`).
- ⬜ **Favoritos / alertas guardadas** por usuario.
- ⬜ **Modo widget embebible** (iframe) para sitios de terceros.
- ⬜ **Rendimiento**: precarga de tiles y virtualización de listas largas.
- ⬜ **Accesibilidad WCAG 2.1 AA**: auditoría completa con herramientas automáticas y revisión manual.
- ⬜ **Tests E2E** (Playwright) de login, alertas, baja de cuenta y panel admin.
- ⬜ **Tests de Edge Functions**: cubrir `_shared/` (CORS, token admin, errores, borrado de cuenta).
- ⏸️ **Internacionalización completa**: claves de `LanguageProvider`, textos hardcodeados y tests de i18n (aplazado por decisión del usuario; hoy la UI está en español).

### P3 — Largo plazo

- ✅ **Dependencia `resend` sin uso en el Worker** *(hecho 2026-12-30)*: eliminada de `worker/package.json`, `worker/package-lock.json` y `Env.RESEND_API_KEY`; `npm ls resend` vacío y `wrangler deploy --dry-run` OK.
- ✅ **Documentación de esquema desactualizada** *(hecho 2026-12-30)*: todas las guías y `_shared/delete-account.ts` remiten a `supabase/migrations/`; retirados `supabase_schema.sql` y `supabase/legacy/`.
- ✅ **Logs de depuración en el frontend** *(hecho 2026-12-30)*: `src/utils/logger.ts` condiciona `debug`/`info` a `import.meta.env.DEV` y centraliza `warn`/`error`; migradas las llamadas `console.*` de `src/`.
- ✅ **Cobertura de tests del Worker** *(hecho 2026-12-30)*: 8 archivos y **63 tests**; añadidos `routes.test.ts` (validación de rutas API/test/auth), `cron.test.ts` (`cfgGet`/`cfgSet`, `recordCronResult`, umbral de avisos y lock de `runAlertsCheck`) y `notifications.test.ts` (deduplicación por fenómeno+zona y preferencias de fenómenos). `daily.ts`, `senders.ts` y `pages/` siguen sin tests (no exigidos por el criterio).
- ✅ **Supresiones de ESLint puntuales** *(hecho 2026-12-30)*: retiradas las 2 `exhaustive-deps` (con `gotoRef`) y la de `react-refresh` (contexto separado en `auth-context.ts`); solo se mantiene el `any` documentado de `worker/src/config.ts`.
- ⬜ App **nativa** (Capacitor/React Native) reutilizando la lógica de servicios.
- ⬜ **Predicciones** por localidad además de avisos.
- ⬜ Integración con **más fuentes** (MeteoGalicia, AEMET por autonomías…).
- ⬜ **Multi-país** (extender el modelo CAP más allá de España).
- ⬜ Panel admin con **roles** (admin/operador) y 2FA.

---

## Deuda técnica abierta

| Ítem | Detalle | Prioridad |
|---|---|---|
| Smoke test del panel tras `0004` | Falta abrir Configuración en producción, guardar y releer un valor; y probar la TestCard «Resumen Telegram». | P0 |
| Baseline `0001` no es `pg_dump` | Verificado contra producción (columnas, tipos, defaults, índices, RLS), pero sin prueba de restauración completa desde cero. | P2 |
| `0002` índice dedup | Canónico `(user_id, type, alert_id)` + complementario `sin_usuario`; verificado en producción. | ✅ |
| Auditoría dev raíz | ✅ 0 avisos tras `npm audit fix` + override `workbox-build.glob` → `glob@^15.0.20` (2026-12-30). | ✅ |
| `useAdminState.ts` | Hook de lógica del panel admin en un solo archivo (1.358 líneas, sin JSX); candidato a partir por dominio si vuelve a crecer. | P2 |
| `worker/src/pages/dashboard.ts` | Plantilla HTML del dashboard del Worker (951 líneas, sin lógica de negocio). | P3 |
| TypeScript del Worker | ✅ Flags estrictos activados y `npm run typecheck` limpio (2026-12-30). | ✅ |
| Fechas en el Worker | ✅ `date.ts` + `clientDate.ts`; cero formateos ad hoc y 4 fechas sin zona horaria corregidas (2026-12-30). | ✅ |
| Páginas de diagnóstico | ✅ `public/test.html` y `public/debug.html` eliminadas; `TROUBLESHOOTING.md` actualizado (2026-12-30). | ✅ |
| Edge Functions fuera de CI | ✅ Job `edge-functions` con `deno lint` + `deno check` y `deno.json` en el repo (2026-12-30). | ✅ |
| Cobertura sin medir | ✅ `@vitest/coverage-v8`, umbral 60 % en `src/services` y `src/context` y paso `--coverage` en CI (2026-12-30). | ✅ |
| `resend` sin uso (Worker) | ✅ Eliminado de `package.json`, `package-lock.json` y `Env` (2026-12-30). | ✅ |
| Docs de esquema | ✅ Referencias unificadas a `supabase/migrations/` (2026-12-30). | ✅ |
| `console.log` en frontend | ✅ Logger en `src/utils/logger.ts`; `debug`/`info` solo en DEV (2026-12-30). | ✅ |
| Tests del Worker | ✅ 8 archivos / 61 tests (rutas, cron, lock, contadores y deduplicación; 2026-12-30). | ✅ |
| Supresiones ESLint | ✅ Retiradas las de hooks y `react-refresh`; solo queda el `any` documentado de `worker/src/config.ts` (2026-12-30). | ✅ |

## Cómo usar este archivo

1. Toma siempre el primer ítem `⬜` de mayor prioridad (P0 → P1 → P2 → P3).
2. Al empezar, cámbialo a `🔄 En curso`; al terminar, a `✅` y anótalo en [CHANGELOG.md](CHANGELOG.md).
3. Mueve el ítem hecho a la sección «Cerrado en la revisión» solo durante la revisión en curso; el histórico vive en el CHANGELOG.
4. Si detectas deuda técnica nueva, añádela a la tabla con su prioridad antes de abrir una PR.
