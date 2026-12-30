# Integraciones y APIs — MeteoAlerta

> Documentación de las APIs y servicios externos con los que se comunica el proyecto.

## Índice

1. [AEMET OpenData](#aemet-opendata)
2. [Supabase](#supabase)
3. [Cloudflare Worker](#cloudflare-worker)
4. [Edge Functions](#edge-functions)
5. [Zippopotam.us (geocodificación)](#zippopotamus-geocodificación)
6. [Mapas (tiles)](#mapas-tiles)

---

## AEMET OpenData

- **Web**: https://opendata.aemet.es/
- **Uso**: obtención de avisos meteorológicos (CAP) y predicciones para España.
- **Clave**: vive en los **secrets del Worker** (`AEMET_API_KEY`) — ya no se envía al navegador. Registro: https://opendata.aemet.es/clinorecusrv/api/registro/delegate
- **Cliente**: el Worker (`worker/src/maps.ts` → `fetchAemetFullPrediction`); el frontend solo llama a `GET /api/national-prediction` y a `GET /api/alerts` del Worker.

### Notas importantes

- La app **no llama directamente a AEMET desde el navegador en producción**: la ingesta la realiza el **Cloudflare Worker** y el frontend recibe los datos ya persistidos.
- El parámetro `VITE_USE_MOCK=true` activa datos de ejemplo (`getMockAlerts`) sin necesidad de API key.
- Respuesta AEMET (`AemetApiResponse`):
  ```ts
  { descripcion: string; estado: number; datos: string; metadatos: string }
  ```
  Donde `datos` y `metadatos` son URLs que a su vez devuelven JSON.

### Mapeo de severidad (AEMET → App)

| AEMET (CAP) | App |
|---|---|
| `Extreme` | `red` |
| `Severe` | `orange` |
| `Moderate` | `yellow` |
| `Minor` | `green` |
| otro | `unknown` |

---

## Supabase

- **Cliente JS**: `src/lib/supabase.ts` (singleton con `createClient`).
- **Auth**: registro/login de usuarios (`supabase.auth.signUp`, `signInWithPassword`).
- **Base de datos**: tabla `public.users` — esquema en [`supabase/migrations/`](supabase/migrations/README.md).
- **RLS**: habilitado con políticas de acceso propio (ver [SECURITY.md](SECURITY.md)).

### Tabla `public.users`

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | Referencia a `auth.users` |
| `email` | text unique | |
| `name` | text | |
| `phone` | text | |
| `postal_code` | text | |
| `language` | text | Defecto `'es'` |
| `is_verified` | boolean | |
| `preferred_severities` | text[] | Defecto `{yellow, orange, red}` |
| `preferred_event_types` | text[] | |
| `daily_forecast` | boolean | Se envía en el `options.data` del signup |
| `created_at` | timestamptz | |

> El perfil se crea automáticamente mediante un **Database Trigger** en Supabase durante el signup.

---

## Cloudflare Worker

**URL base**: `https://aemet-supabase-service.alertasmeteo.workers.dev`

Servicio externo (no incluido en este repositorio) que centraliza las tareas de servidor:

| Función | Descripción |
|---|---|
| `GET /api/alerts` | Devuelve las alertas activas (las consume `getAlerts()` del frontend). |
| `POST /login` | Devuelve una cookie de sesión (usada por las Edge Functions admin). |
| `GET /health`, `/api/health` | Health check. |
| `/test-*` | Tests de servicios: cron, imagen, info, email, mapa, resumen, forecast/push de Telegram, X, push, predicción nacional. |
| Cron (AEMET) | Ingesta periódica de avisos AEMET → Supabase. |
| Email / Telegram / X | Envío de notificaciones y resúmenes. |
| Push | Envío de notificaciones push a suscriptores. |

El frontend lo usa directamente en:
- `src/services/aemet.ts` → `getAlerts()`
- `src/hooks/usePushNotifications.ts` → `WORKER_BASE_URL` (suscripción push)

---

## Edge Functions

Todas en `supabase/functions/<nombre>/index.ts`, ejecutadas en Deno.

### `admin-auth`
- **POST** login de administrador.
- Verifica `ADMIN_USERNAME`/`ADMIN_PASS` con comparación a tiempo constante.
- Devuelve **token HMAC-SHA256** con formato `{expiresAt}.{firma}` (verificado en el frontend y en las demás functions).
- Secrets: `ADMIN_USERNAME`, `ADMIN_PASS`, `ADMIN_TOKEN_SECRET`.

### `admin-api`
- API de datos del panel admin (usuarios, estadísticas, notificaciones, auditoría, config…).
- Requiere header de token; usa `SUPABASE_SERVICE_ROLE_KEY` para saltarse RLS (solo desde el backend).
- Secrets: `ADMIN_TOKEN_SECRET`, `ADMIN_USERNAME`.

### `admin-worker`
- Proxy autenticado desde el admin hacia el **Cloudflare Worker**.
- Inicia sesión en el Worker (`/login`) y cachea la cookie en memoria del isolate.
- **Allowlist SSRF**: solo permite pasar through a endpoints de test conocidos (`/test-cron`, `/test-email`, `/test-telegram-summary`, `/health`…).
- Secrets: `ADMIN_TOKEN_SECRET`, `ADMIN_USERNAME`, `WORKER_URL`, `WORKER_USER`, `WORKER_PASS`.

### `send-confirmation`
- Envía el email de confirmación de registro por SMTP (Nodemailer → `smtp.gmail.com`).
- Incluye link de baja con token HMAC (`UNSUBSCRIBE_SECRET`) con forma `/unsubscribe?email=...&token=...`.
- Puede invocar tests del Worker (`WORKER_*`).
- Secrets: `SMTP_USER`, `SMTP_PASS`, `UNSUBSCRIBE_SECRET`, `SUPPORT_EMAIL`, `WORKER_URL`, `WORKER_USER`, `WORKER_PASS`.

### `direct-unsubscribe`
- Procesa la baja desde el link del email **sin sesión** (valida el token HMAC).
- Usa Service Role para actualizar la BD.
- Secrets: `UNSUBSCRIBE_SECRET`.

### `delete-user`
- Borra un usuario de `auth.users` y sus datos (Service Role).
- Secrets: `SUPABASE_SERVICE_ROLE_KEY` (auto inyectada).

---

## Zippopotam.us (geocodificación)

- **Endpoint**: `https://api.zippopotam.us/es/{codigo_postal}`
- **Cliente**: `src/services/cpGeocode.ts`
- Gratis, sin API key, CORS abierto.
- Devuelve latitud/longitud del CP español.
- **Caché** en `localStorage` (`meteoalerta-cp-coords`), incluidos los fallos (404).
- **Concurrencia**: 5 peticiones en paralelo, guardado cada 20 resultados, con `AbortController` al desmontar.

---

## Mapas (tiles)

- **Leaflet** + `react-leaflet` en `MapView.tsx` y `AdminMap.tsx`.
- Fuentes de tiles (sin API key, con atribución obligatoria):
  - **OpenStreetMap** (claro)
  - **Esri Dark Gray Canvas** (modo oscuro)
- ⚠️ No usar CARTO basemaps: ahora exige API key y devuelve tiles de error (incidente registrado en el changelog).

---

## Notas de integración

- Los errores de las Edge Functions se extraen del body JSON (`extractFnError` en `admin/helpers.ts`) para mostrar el motivo real en el admin.
- Si cambias la URL del Worker, actualiza `WORKER_URL` en las Edge Functions **y** `WORKER_BASE_URL` en `src/hooks/usePushNotifications.ts`.
