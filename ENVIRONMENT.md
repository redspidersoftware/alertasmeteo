# Variables de Entorno — MeteoAlerta

> Todas las variables de entorno del proyecto, dónde se configuran y para qué sirven.

**Nunca subas `.env` a Git.** Ya está en `.gitignore`. Usa `.env.example` como plantilla.

## Frontend (Vite)

Se configuran en el archivo local `.env` (desarrollo) y en el dashboard de Vercel (producción).

| Variable | Obligatoria | Ejemplo / Defecto | Descripción |
|---|---|---|---|
| `VITE_USE_MOCK` | Sí | `true` (dev) / `false` (prod) | Si es `true`, la app usa datos de ejemplo (`getMockAlerts`) en lugar de llamadas reales. |
| `VITE_SUPABASE_URL` | Sí | `https://xxxx.supabase.co` | URL del proyecto Supabase. |
| `VITE_SUPABASE_ANON_KEY` | Sí | `eyJhbGciOi...` | Clave anónima pública de Supabase. |
| `VITE_GITHUB_REPO` | No | `redspidersoftware/alertasmeteo` | Repo cuyo CI se muestra en el admin (pestaña Tests). Debe ser público para leer la API de GitHub sin token. |
| `VITE_WORKER_URL` | No | `https://aemet-supabase-service.alertasmeteo.workers.dev` | URL base del Cloudflare Worker (ver `src/lib/runtime.ts`). Si se omite se usa producción. |
| `VITE_APP_URL` | No | `https://alertasmeteo.vercel.app` | URL pública de la app para textos legales y enlaces. Si se omite se usa producción. |

### Archivo `.env.example`

```
# Modo de datos (la API key de AEMET ya NO va en el frontend: vive en el Worker)
VITE_USE_MOCK=true

# Supabase Configuration
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
```

> ⚠️ Solo las variables con prefijo `VITE_` están disponibles en el navegador (`import.meta.env.VITE_*`). Las demás no se incluyen en el build.

### En Vercel

1. **Settings → Environment Variables**
2. Añade cada variable marcando **Production, Preview y Development**
3. Tras guardar, **redeploy** desde el banner que aparece (ver [TROUBLESHOOTING.md](TROUBLESHOOTING.md))

---

## Edge Functions de Supabase (secrets)

Se configuran en **Supabase Dashboard → Edge Functions → Secrets** (o con `supabase secrets set`).

### `admin-auth` — Login del panel admin

| Secret | Descripción |
|---|---|
| `ADMIN_USERNAME` | Usuario del panel admin. |
| `ADMIN_PASS` | Contraseña del panel admin. |
| `ADMIN_TOKEN_SECRET` | Secreto HMAC para firmar/verificar tokens (SHA-256). Usa una cadena larga y aleatoria. |

### `admin-api` — API de datos del admin

| Secret | Descripción |
|---|---|
| `ADMIN_TOKEN_SECRET` | Mismo secreto que en `admin-auth` (debe coincidir). |
| `ADMIN_USERNAME` | Mismo usuario que en `admin-auth`. |
| `SUPABASE_SERVICE_ROLE_KEY` | Clave Service Role (la inyecta Supabase automáticamente). |

### `admin-worker` — Proxy al Cloudflare Worker

| Secret | Descripción |
|---|---|
| `ADMIN_TOKEN_SECRET` | Mismo secreto que `admin-auth`. |
| `ADMIN_USERNAME` | Mismo usuario que `admin-auth`. |
| `WORKER_URL` | URL base del Worker (defecto: `https://aemet-supabase-service.alertasmeteo.workers.dev`, ver `supabase/functions/_shared/origins.ts`). |
| `APP_URL` | URL pública del frontend para CORS y plantillas de correo (defecto: `https://alertasmeteo.vercel.app`). |
| `CORS_ORIGINS` | Orígenes extra permitidos en CORS, separados por comas (opcional). |
| `WORKER_USER` | Usuario para autenticarse en el Worker (`/login`). |
| `WORKER_PASS` | Contraseña para autenticarse en el Worker. |

### `send-confirmation` — Email de confirmación

| Secret | Descripción |
|---|---|
| `SMTP_USER` | Usuario SMTP para enviar el email (usa `smtp.gmail.com` vía Nodemailer → cuenta Gmail con contraseña de aplicación). |
| `SMTP_PASS` | Contraseña SMTP. |
| `UNSUBSCRIBE_SECRET` | Secreto HMAC para el link de baja en los correos. |
| `SUPPORT_EMAIL` | Dirección de destino del soporte (defecto: `ochentainueve@gmail.com`). Puede ser sobrescrita por configuración del Worker. |
| `APP_URL` | URL pública del frontend para los enlaces de los correos (defecto: `https://alertasmeteo.vercel.app`). |
| `CORS_ORIGINS` | Orígenes extra permitidos en CORS, separados por comas (opcional). |
| `WORKER_URL` / `WORKER_USER` / `WORKER_PASS` | Para invocar tests del Worker. |

El link de baja que genera tiene la forma: `/unsubscribe?email=...&token=...`

### `direct-unsubscribe` — Baja sin sesión

| Secret | Descripción |
|---|---|
| `UNSUBSCRIBE_SECRET` | Debe coincidir con el de `send-confirmation`. |

### `delete-user` — Borrado de usuario

| Secret | Descripción |
|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | Inyectada por Supabase; necesaria para `auth.admin.deleteUser()` (borra de `auth.users`). |

---

## Cloudflare Worker (fuera de este repo)

El Worker `aemet-supabase-service` gestiona: ingesta de AEMET (cron), emails, Telegram, push y tests de servicios. Sus credenciales (usuario/contraseña del login) se guardan como secrets del Worker y se consumen desde `WORKER_USER`/`WORKER_PASS` en las Edge Functions.

Variables opcionales del Worker (secrets/vars de Cloudflare, ver `worker/src/env.ts` y `worker/src/origins.ts`):

| Variable | Defecto | Descripción |
|---|---|---|
| `APP_URL` | `https://alertasmeteo.vercel.app` | URL pública del frontend usada en enlaces de correos, Telegram y redirecciones de recuperación. |
| `WORKER_URL` | `https://aemet-supabase-service.alertasmeteo.workers.dev` | URL pública del propio Worker. |
| `CORS_ORIGINS` | — | Orígenes adicionales permitidos en CORS, separados por comas. |

---

## Checklist por entorno

### Desarrollo local
- [ ] `.env` creado desde `.env.example`
- [ ] `VITE_USE_MOCK=true` (para no depender de API key/Worker)

### Producción (Vercel)
- [ ] `VITE_SUPABASE_URL` ✅
- [ ] `VITE_SUPABASE_ANON_KEY` ✅
- [ ] `VITE_USE_MOCK=false` ✅
- [ ] Redeploy tras cualquier cambio de variables
- [ ] *(La API key de AEMET ya **no** es una variable de Vercel: vive en los secrets del Worker, `AEMET_API_KEY`)*

### Supabase (Edge Functions)
- [ ] Secrets de `admin-auth` configurados y coincidentes en `admin-api` y `admin-worker`
- [ ] `UNSUBSCRIBE_SECRET` idéntico en `send-confirmation` y `direct-unsubscribe`
- [ ] SMTP configurado para `send-confirmation`
