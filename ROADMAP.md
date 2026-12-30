# Hoja de ruta — MeteoAlerta

> Documento vivo de **pendientes priorizados y deuda técnica**. Lo que ya está hecho se registra en [CHANGELOG.md](CHANGELOG.md).
> Leyenda: `⬜ Pendiente` · `🔄 En curso` · `⏸️ Aplazado` · `P0` urgente · `P1` siguiente · `P2` medio plazo · `P3` largo plazo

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

---

## Pendientes priorizados

### P0 — Hacer ya (operación y verificación)

- ⬜ **Smoke test del panel tras `0004`** en producción: abrir Configuración, guardar un valor y releerlo (verifica que el Worker y las Edge Functions siguen leyendo `app_config.value` como `text`). *Criterio*: guardar/cancelar sin error y valor visible sin comillas. Incluye probar la TestCard «Resumen Telegram» en el panel.
- ⬜ **`/api/national-prediction` devuelve 502 `AEMET API error: Unauthorized`** (detectado el 2026-12-30 tras el despliegue): `/api/alerts` responde 200 con avisos, pero la descarga de la predicción nacional recibe 401 de AEMET. Revisar la `AEMET_API_KEY` del Worker, el cupo o el endpoint `prediccion/nacional/hoy`. *Criterio*: el endpoint responde 200 con el texto de predicción.

### P1 — Siguiente iteración (calidad y estructura)

Sin pendientes abiertos.

### P2 — Medio plazo (producto y deuda)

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
| `useAdminState.ts` | Hook de lógica del panel admin en un solo archivo (1.358 líneas, sin JSX); candidato a partir por dominio si vuelve a crecer. | P2 |
| `worker/src/pages/dashboard.ts` | Plantilla HTML del dashboard del Worker (951 líneas, sin lógica de negocio). | P3 |

## Cómo usar este archivo

1. Toma siempre el primer ítem `⬜` de mayor prioridad (P0 → P1 → P2 → P3).
2. Al empezar, cámbialo a `🔄 En curso`; al terminar, elimínalo de esta hoja y anótalo en [CHANGELOG.md](CHANGELOG.md).
3. Si detectas deuda técnica nueva, añádela a la tabla con su prioridad antes de abrir una PR.
