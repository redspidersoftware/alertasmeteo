# Hoja de ruta — MeteoAlerta

> Documento vivo de **pendientes priorizados y deuda técnica**. Lo que ya está hecho se registra en [CHANGELOG.md](CHANGELOG.md).
> Leyenda: `⬜ Pendiente` · `🔄 En curso` · `✅ Hecho` · `⏸️ Aplazado` · `P0` urgente · `P1` siguiente · `P2` medio plazo · `P3` largo plazo

**Última revisión**: 2026-12-28 · **Versión**: 3.1.0 (`package.json`)

## Estado actual

| Señal | Valor |
|---|---|
| Tests | **129/129** en 17 archivos (Vitest) + **21/21** del Worker |
| Lint / typecheck | **0 errores, 0 warnings** (frontend y Worker) |
| Build | Chunk principal **200 KB** (54 KB gzip); precache PWA 1,26 MB |
| Auditoría de dependencias | Raíz (`--omit=dev`): **0** · Worker: **0** · Raíz dev: 12 avisos sin breaking fix |
| Base de datos | `supabase/migrations/` **0001–0004 ejecutados y verificados** en producción (2026-12-28) |
| Producción | Frontend en Vercel (bundle `index-C847d7fp.js`) · Edge Functions desplegadas · Worker desplegado el 2026-12-28 (versión `3927574d`) |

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

- ⬜ **Partir `NuevaPage.tsx` (~3.080 líneas) y `AdminPage.tsx` (~3.000)** + `worker/src/index.ts` (~2.150). Propuesta: extraer por pestaña/subcomponentes y hooks (`useAlerts`, `usePrediction`, `useAuthForms`, etc.) sin cambiar comportamiento. *Criterio*: ningún archivo de componente > 600 líneas; build y tests verdes.
- ⬜ **Un reloj compartido para las tarjetas**: hoy cada `AlertCard` mantiene su propio `useNow` (N tarjetas → N intervalos). Pasar `now` por contexto/prop desde `NuevaPage` (ya lo tiene con `useNow`). *Criterio*: un solo intervalo para toda la lista.
- ⬜ **Tests donde falta cobertura**: `UnsubscribePage`, `NuevaPage` (flujos de login/registro/tab), `services/aemet.ts` y `AlertCard`. ✅ `useAlertDynamics` y `AuthContext` hechos el 2026-12-28. *Criterio*: cobertura de líneas ≥ 60 % en `src/services` y `src/context`.
- ⬜ **Duplicación restante**: etiquetas de severidad copiadas en varias pantallas (unificar en `theme/severity.ts`), 5 formas distintas de formatear fechas (unificar en `utils/date.ts`), `extractFnError` fuera de `admin/helpers.ts` si lo usan más consumidores. *Criterio*: una sola fuente por helper y tests existentes sin cambios.
- ⬜ **Rigor de TypeScript**: activar `noUncheckedIndexedAccess` y `exactOptionalPropertyTypes` y resolver los errores resultantes. *Criterio*: `tsc -b` limpio con ambos flags.
- ⬜ **Avisos de dependencias de desarrollo (raíz)**: 12 restantes (11 moderados, 1 alto) que solo se resuelven con `npm audit fix --force` (cambios mayores en herramientas de build/PWA). Evaluar actualización controlada o documentar el riesgo aceptado. *Criterio*: `npm audit` de dev en 0 o justificación en esta hoja.
- ⬜ **Presupuesto de rendimiento en CI**: fallar si el chunk principal supera 350 KB o el precache supera 1,5 MB. *Criterio*: check en `.github/workflows/ci.yml`.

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
| Archivos gigantes | `NuevaPage.tsx`, `AdminPage.tsx`, `worker/src/index.ts` concentran la mayor parte del código. | P1 |
| Fechas y severidad duplicadas | Varias implementaciones de formato de fecha y etiquetas de severidad en componentes. | P1 |
| Reloj por tarjeta | Cada `AlertCard` tiene su propio intervalo de 60 s (`React.memo` ya aplicado; falta contexto de reloj). | P1 |
| `supabase/legacy/` | SQL histórico conservado como referencia; la fuente vigente es `supabase/migrations/`. | P3 |

## Cómo usar este archivo

1. Toma siempre el primer ítem `⬜` de mayor prioridad (P0 → P1 → P2 → P3).
2. Al empezar, cámbialo a `🔄 En curso`; al terminar, a `✅` y anótalo en [CHANGELOG.md](CHANGELOG.md).
3. Mueve el ítem hecho a la sección «Cerrado en la revisión» solo durante la revisión en curso; el histórico vive en el CHANGELOG.
4. Si detectas deuda técnica nueva, añádela a la tabla con su prioridad antes de abrir una PR.
