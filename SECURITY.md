# Seguridad — MeteoAlerta

> Cómo está protegido el proyecto, qué medidas aplican y qué revisar ante cambios.

## Principios

1. **Nunca exponer secretos en el cliente.** Todo lo que va en `VITE_*` es público (va en el bundle JS).
2. **La API key de AEMET no viaja al navegador en producción**: la ingesta la hace el Cloudflare Worker.
3. **Menor privilegio**: RLS en la BD y Service Role solo en Edge Functions del backend.
4. **Tokens con expiración** para el panel admin, firmados con HMAC.

## Capas de protección

### 1. Variables de entorno

- `.env` y `.env.local` están en `.gitignore`.
- En producción se configuran en Vercel (Settings → Environment Variables).
- La única clave "pública" esperada es `VITE_SUPABASE_ANON_KEY` (diseñada para ser pública, su seguridad la da RLS).
- Ver [ENVIRONMENT.md](ENVIRONMENT.md).

### 2. Row Level Security (RLS) en Supabase

Esquema en [`supabase/migrations/`](supabase/migrations/README.md), tabla `public.users`:

| Política | Permite |
|---|---|
| `Users can view own data` | `SELECT` solo de la propia fila (`auth.uid() = id`) |
| `Users can update own data` | `UPDATE` solo de la propia fila |
| `Users can insert own data` | `INSERT` solo de la propia fila (`WITH CHECK`) |

> ✅ **Resuelto**: la política insegura `Allow all auth users to read all profiles` (cualquier usuario autenticado leía todos los nombres/emails) fue **eliminada** del esquema. El panel admin real (`/admin`) nunca dependió de ella: usa la Edge Function `admin-api` con Service Role.
> **Migración**: si la política aún existe en tu base de datos, ejecuta en el SQL Editor de Supabase:
> ```sql
> drop policy if exists "Allow all auth users to read all profiles" on public.users;
> ```
> En el cliente solo quedan las funciones que acceden a la **propia** fila (`getUserProfile`, `updateUser`); `getUsers()` y `verifyUser()` (que listaban/buscan todos los usuarios) fueron eliminadas del código.

**Revisar**: al añadir tablas nuevas, activa RLS (`enable row level security`) y define políticas explícitas. Sin política, la tabla es inaccesible para el cliente (fail-safe).

### 3. Panel de administración (`/admin`)

- Login contra Edge Function `admin-auth`.
- Contraseña comparada con **comparación a tiempo constante** (`timingSafeEqual`) contra `ADMIN_PASS`.
- Token emitido: `{expiresAt}.{hmac-sha256}` firmado con `ADMIN_TOKEN_SECRET`.
- El token se guarda en `sessionStorage` (`TOKEN_KEY`) y se verifica en cada llamada a `admin-api` / `admin-worker`.
- **Caducidad**: si el token expira, se cierra sesión automáticamente y se explica el motivo en el login.
- El usuario/contraseña del admin **no** son usuarios de Supabase Auth: son secrets dedicados.

### 4. Edge Functions con Service Role

`admin-api`, `delete-user`, `direct-unsubscribe` usan `SUPABASE_SERVICE_ROLE_KEY` (bypassa RLS). Por eso:

- Solo se ejecutan en el backend (Deno), nunca en el navegador.
- `admin-api` exige token HMAC válido antes de tocar la BD.
- `direct-unsubscribe` solo acepta links firmados con `UNSUBSCRIBE_SECRET`.

### 5. Protección SSRF en `admin-worker`

El proxy al Cloudflare Worker implementa una **allowlist** de endpoints (`ALLOWED_TESTS`): solo `/test-cron`, `/test-email`, `/health`, etc. Cualquier otra ruta es rechazada, evitando que se use el Worker como puente a URLs arbitrarias.

### 6. Links de baja (unsubscribe)

- Todos los emails incluyen un link de baja con **token HMAC** (`UNSUBSCRIBE_SECRET`).
- `direct-unsubscribe` valida el token sin requerir sesión del usuario.
- `UNSUBSCRIBE_SECRET` debe ser **idéntica** en `send-confirmation` y `direct-unsubscribe`.

### 7. CORS

Las Edge Functions devuelven `Access-Control-Allow-Origin: *` con los headers estándar de Supabase. Es aceptable porque la autenticación real es el token HMAC / la anon key + RLS, no el origen.

## Datos personales

- Campos del usuario: email, nombre, teléfono, código postal, idioma, preferencias de aviso.
- Borrado: función `delete-user` elimina `auth.users` y datos asociados.
- Baja de comunicaciones: link en todos los emails (`direct-unsubscribe`).

## Checklist de seguridad ante cambios

- [ ] ¿Añadí una variable nueva? ¿Es `VITE_*`? ¿Es seguro que sea pública?
- [ ] ¿Añadí una tabla? ¿RLS activada y políticas definidas?
- [ ] ¿Añadí una Edge Function? ¿Valida token/secret antes de usar Service Role?
- [ ] ¿Toqué el login admin? ¿Se mantiene `timingSafeEqual` y expiración del token?
- [ ] ¿Cambié secretos? ¿Están en Supabase Secrets, no en el repo?
- [ ] ¿Hay algún `.env` o key suelto en el historial de Git? (revisar con `git log -p`)

## Reportar un problema

Si encuentras una vulnerabilidad, no abras un issue público. Contacta al mantenimiento (email de soporte configurable vía `SUPPORT_EMAIL`).
