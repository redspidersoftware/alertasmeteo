# Panel de Administración — MeteoAlerta

> Guía del panel `/admin`: acceso, secciones, seguridad y mantenimiento.
>
> **¿Solo necesitas usar el panel?** → [MANUAL_ADMIN.md](MANUAL_ADMIN.md) (manual de usuario: login, las 8 pestañas, tests y flujos paso a paso). También está integrado en el propio panel: botón **Manual** en la cabecera y enlace "Ver el manual" en la pantalla de login.

## Acceso

- **URL**: `https://<tu-dominio>/admin`
- **Login**: usuario y contraseña configurados como secrets en Supabase:
  - `ADMIN_USERNAME`
  - `ADMIN_PASS`
  - `ADMIN_TOKEN_SECRET` (firma HMAC del token de sesión)

El login se resuelve en la Edge Function **`admin-auth`** ([`supabase/functions/admin-auth/index.ts`](supabase/functions/admin-auth/index.ts)):

- Comparación de contraseña a **tiempo constante** (evita timing attacks).
- Devuelve un token con formato `{expiresAt}.{hmac-sha256}`.
- El token se guarda en **`sessionStorage`** y caduca: al expirar se cierra sesión automáticamente y se explica el motivo en el login.

> Este login **no** usa Supabase Auth: es un sistema propio con secrets dedicados.

## Arquitectura del panel

```
/admin  (AdminPage.tsx)
   │
   ├─ admin-auth      → login y token HMAC
   ├─ admin-api       → datos (usuarios, stats, notifs, auditoría, config)
   └─ admin-worker    → proxy autenticado al Cloudflare Worker (tests, salud)
```

- **`admin-api`** usa `SUPABASE_SERVICE_ROLE_KEY` (bypassa RLS) solo tras validar el token.
- **`admin-worker`** inicia sesión en el Worker (`/login`), cachea la cookie del isolate y solo permite endpoints **allowlisteados** (prevención de SSRF).

### Código fuente

La lógica está partida en módulos (`src/components/admin/`):

| Archivo | Responsabilidad |
|---|---|
| `AdminPage.tsx` | Contenedor: login, pestañas, estado global, toasts |
| `admin/types.ts` | Tipos (`AdminUser`, `AdminStats`, `Tab`…) y constantes (`TOKEN_KEY`, `TOTAL_POSTAL_PAGES`) |
| `admin/helpers.ts` | Formateo (`fmtDT`, `rel`), severidad (`sev`), auditoría (`parseAudit`), CSV (`downloadCsv`), errores (`extractFnError`) |
| `admin/AdminUi.tsx` | Design system: `BTN`, `Card`, `StatCard`, `inputCls`, `Loading`, `Empty`… |
| `admin/DataTable.tsx` | Tablas ordenables y paginadas |
| `admin/RecipientPreview.tsx` | Preview de destinatarios de una notificación |
| `admin/PostalTools.tsx` | Import/export CSV de códigos postales |
| `admin/TestUi.tsx` | Tarjetas de tests del Worker |
| `admin/CiStatus.tsx` | Estado del CI de GitHub Actions en la pestaña Tests |
| `admin/useTestSelects.ts` | Selects para lanzar tests |
| `AdminMap.tsx` / `MapControls.tsx` | Mapa del admin (zoom/localizar compartidos) |
| `AdminWidgets.tsx` | `HealthBadge`, `BarChart`, `DonutChart` |

## Secciones (pestañas)

Hay 8 pestañas (definidas en el tipo `Tab` de `admin/types.ts`):

1. **Panel** — resumen: salud de servicios, estadísticas clave, tendencias.
2. **Alertas** — alertas activas de AEMET.
3. **Notificaciones** — log de envíos, preview de destinatarios, estadísticas.
4. **Usuarios** — listado, buscador global, ficha con drawer, borrado.
5. **Códigos Postales** — cobertura CP→zona AEMET, import/export CSV, edición desde el mapa.
6. **Mapa Alertas** — mapa interactivo de alertas activas por código postal.
7. **Configuración** — ajustes del sistema (email de contacto configurable, etc.).
8. **Tests** — estado del CI de GitHub Actions (lint/test/build, sin token, caché 5 min) + ejecución de tests del Worker: AEMET, email, Telegram, X (Twitter), push, predicción nacional, cron, mapa, resumen.

> El tablero de control (`loadPanel`) precarga además usuarios y configuración; cada pestaña carga sus datos bajo demanda con caché (`loaded.current`) y auto-refresh.

### Funciones transversales

- **Auto-refresh** de datos.
- **Buscador global**.
- **Auditoría** de acciones.
- **Reloj** en la cabecera.
- **Toasts** de éxito/error.
- **Cierre de sesión automática** al caducar el token.

## Endpoints del Worker usados desde el admin

Allowlist en `admin-worker` (prevención de SSRF):

```
/test-cron · /test-image · /test-info · /test-email · /test-map
/test-summary · /test-daily-forecast-telegram · /test-telegram-summary
/test-push-notification · /test-national-prediction · /test-twitter
/health · /api/health
```

Cualquier otra ruta es rechazada. Para añadir un test nuevo:

1. Añade el endpoint en el **Cloudflare Worker**.
2. Agrégalo al `Set ALLOWED_TESTS` de [`supabase/functions/admin-worker/index.ts`](supabase/functions/admin-worker/index.ts).
3. Despliega la function (`supabase functions deploy admin-worker`).
4. (Opcional) Añade la tarjeta de test en `admin/TestUi.tsx`.

## Seguridad

- Token HMAC con expiración verificado en cada llamada.
- Secrets en Supabase Dashboard → Edge Functions → Secrets (nunca en el repo).
- Ver [SECURITY.md](SECURITY.md).

### Secrets requeridos

| Secret | Functions |
|---|---|
| `ADMIN_USERNAME` | `admin-auth`, `admin-api`, `admin-worker` |
| `ADMIN_PASS` | `admin-auth` |
| `ADMIN_TOKEN_SECRET` | `admin-auth`, `admin-api`, `admin-worker` (¡debe coincidir!) |
| `WORKER_URL`, `WORKER_USER`, `WORKER_PASS` | `admin-worker` |

## Solución de problemas

- Errores "non-2xx" genéricos → se muestra el error real del body JSON (`extractFnError`).
- Sesión que se cierra → token caducado (normal) o secrets inconsistentes (revisar).
- Tests que no conectan → verificar `WORKER_*` y salud del Worker.

Guía completa: [TROUBLESHOOTING.md](TROUBLESHOOTING.md).

Uso diario del panel: [MANUAL_ADMIN.md](MANUAL_ADMIN.md).
