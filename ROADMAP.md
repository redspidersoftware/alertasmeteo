# Hoja de ruta — MeteoAlerta

> Documento vivo de **pendientes priorizados y deuda técnica**. Lo que ya está hecho se registra en [CHANGELOG.md](CHANGELOG.md).
> Leyenda: `⬜ Pendiente` · `🔄 En curso` · `✅ Hecho` · `⏸️ Aplazado` · `P0` urgente · `P1` siguiente · `P2` medio plazo · `P3` largo plazo

**Última revisión**: 2026-12-29 · **Versión**: 3.1.0 (`package.json`)

## Estado actual

| Señal | Valor |
|---|---|
| Tests | **147/147** en 19 archivos (Vitest) + **21/21** del Worker |
| Lint / typecheck | **0 errores, 0 warnings** (frontend y Worker) |
| Build | Chunk principal **203 KB** (57 KB gzip); precache PWA 1,28 MB |
| Auditoría de dependencias | Raíz (`--omit=dev`): **0** · Worker: **0** · Raíz dev: 12 avisos sin breaking fix |
| Base de datos | `supabase/migrations/` **0001–0004 ejecutados y verificados** en producción (2026-12-28) |
| Producción | Frontend en Vercel (bundle `index-DYC9YdMF.js`) · Edge Functions desplegadas · Worker desplegado el 2026-12-29 (versión `cf1ceff7`) |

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
- ✅ **Migraciones SQL 0001–0004** *(hecho 2026-12-28; ver [supabase/migrations/README.md](supabase/migrations/README.md))*.

### P1 — Siguiente iteración (calidad y estructura)

- ✅ **Partir `NuevaPage.tsx` y `AdminPage.tsx` + `worker/src/index.ts`** *(hecho 2026-12-29)*: extraídos por pestaña/subcomponentes y hooks sin cambiar comportamiento. *Criterio*: ningún archivo de componente > 600 líneas; build y tests verdes.
- ✅ **Un reloj compartido para las tarjetas** *(hecho 2026-12-29)*: `NowContext` + `useSharedNow`; `AlertCard` y `MapView` leen el instante de `NuevaPage` (un solo intervalo).
- ⬜ **Tests donde falta cobertura**: `UnsubscribePage`, `NuevaPage` (flujos de login/registro/tab), `services/aemet.ts` y `AlertCard`. ✅ `useAlertDynamics` y `AuthContext` hechos el 2026-12-28; ✅ `utils/date.ts`, `useSharedNow` y helpers de severidad cubiertos el 2026-12-29. *Criterio*: cobertura de líneas ≥ 60 % en `src/services` y `src/context`.
- ✅ **Duplicación restante** *(hecho 2026-12-29)*: etiquetas de severidad en `theme/severity.ts`, fechas en `utils/date.ts` (reexportadas por `admin/helpers.ts`), `extractFnError` se queda en `admin/helpers.ts` porque no tiene otros consumidores. *Criterio*: una sola fuente por helper y tests existentes sin cambios.
- ✅ **Rigor de TypeScript** *(hecho 2026-12-29)*: `noUncheckedIndexedAccess` y `exactOptionalPropertyTypes` activados con `tsc -b` limpio.
- ⬜ **Avisos de dependencias de desarrollo (raíz)**: 12 restantes (11 moderados, 1 alto) que solo se resuelven con `npm audit fix --force` (cambios mayores en herramientas de build/PWA). Evaluar actualización controlada o documentar el riesgo aceptado. *Criterio*: `npm audit` de dev en 0 o justificación en esta hoja.
- ✅ **Presupuesto de rendimiento en CI** *(hecho 2026-12-29)*: `scripts/check-budget.mjs` + `npm run budget` en `.github/workflows/ci.yml` (chunk principal ≤ 350 KB, precache ≤ 1,5 MB).

### P2 — Medio plazo (producto)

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
| Auditoría dev raíz | 12 avisos con fix solo vía `--force` (breaking). | P1 |
| `useAdminState.ts` | Hook de lógica del panel admin en un solo archivo (1.357 líneas, sin JSX); candidato a partir por dominio si vuelve a crecer. | P2 |
| `worker/src/pages/dashboard.ts` | Plantilla HTML del dashboard del Worker (950 líneas, sin lógica de negocio). | P3 |
| `supabase/legacy/` | SQL histórico conservado como referencia; la fuente vigente es `supabase/migrations/`. | P3 |

## Cómo usar este archivo

1. Toma siempre el primer ítem `⬜` de mayor prioridad (P0 → P1 → P2 → P3).
2. Al empezar, cámbialo a `🔄 En curso`; al terminar, a `✅` y anótalo en [CHANGELOG.md](CHANGELOG.md).
3. Mueve el ítem hecho a la sección «Cerrado en la revisión» solo durante la revisión en curso; el histórico vive en el CHANGELOG.
4. Si detectas deuda técnica nueva, añádela a la tabla con su prioridad antes de abrir una PR.
