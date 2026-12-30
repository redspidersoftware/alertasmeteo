# Solución de Problemas — MeteoAlerta

> Guía consolidada de errores frecuentes y cómo resolverlos.
>
> **Nota**: las guías puntuales `VERCEL_FIX.md`, `VERCEL_ENV_FIX.md` y `SUPABASE_FIX.md` fueron **consolidadas en este archivo** (2026-12). Los valores de las variables (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) están en [ENVIRONMENT.md](ENVIRONMENT.md) y en Supabase → Settings → API.

---

## Errores de entorno y despliegue

### "Failed to fetch" / la app no conecta con Supabase
1. Ve a Vercel → proyecto `alertasmeteo` → **Settings → Environment Variables** y verifica las 2 variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (la API key de AEMET ya no es una variable de Vercel: vive en los secrets del Worker).
2. Marca las 3 entornos: Production, Preview, Development. **NO pulses "Add" hasta completar todos los campos.**
3. **Redeploy obligatorio** tras cambiar variables (si no, no se inyectan en el build): usa el botón **"Redeploy"** del banner amarillo *"To apply these changes, redeploy your project"* que aparece en Environment Variables (más fiable que el de Deployments).
4. Verifica en **Build Logs** del deployment que aparezcan líneas `VITE_SUPABASE_URL=https://...`. Si no aparecen, las variables no se están inyectando.
5. Valores de las variables: [ENVIRONMENT.md](ENVIRONMENT.md) o Supabase → Settings → API.

### Las variables aparecen `undefined` en producción
- Vercel no las inyectó: sigue los pasos anteriores.
- Comprueba en consola: `console.log(import.meta.env.VITE_SUPABASE_URL)` debe mostrar la URL (no `undefined`).
- Verificación rápida: abre la consola del navegador en `https://alertasmeteo.vercel.app/` y comprueba que no haya errores de red ni variables `undefined`.
- **Último recurso**: en Settings → General → *Build & Development Settings*, añade las variables como prefijo en la *Build Command*:
  ```bash
  VITE_SUPABASE_URL=... VITE_SUPABASE_ANON_KEY=... npm run build
  ```

### Build falla (`npm run build`)
1. Ejecuta el build en local para ver el error real.
2. Suele ser un error de TypeScript (`tsc -b`) — revisa tipos en `src/`.
3. Ejecuta `npm run lint` para detectar problemas de código.

---

## Registro y autenticación

### El registro no funciona en producción
Supabase exige confirmación de email por defecto. Soluciones:
- **Opción 1 (desarrollo/demo)**: desactivar "Confirm email" en Supabase → **Authentication → Providers → Email** → desactivar → Guardar.
- **Opción 2 (producción)**: mantener la confirmación y configurar **Authentication → Email Templates** ("Confirm signup") + un proveedor SMTP (SendGrid, Resend, etc.).
- Si hay usuarios atascados en "Waiting for verification": bórralos en Supabase → Authentication → Users y reintenta.
- Verificación: tras aplicar la Opción 1, registra un usuario nuevo en producción y debe funcionar al instante.

### Los usuarios no se guardan en la tabla `users`
- Comprueba que aplicaste las migraciones de `supabase/migrations/` (tablas + RLS + políticas).
- Revisa los logs de Supabase (Database → Logs).
- El perfil se crea desde la app al iniciar sesión (`AuthContext`): si la tabla está vacía, revisa esos logs o la consola del navegador.

---

## Panel de administración (`/admin`)

### "non-2xx" o error genérico al llamar al admin
- Las Edge Functions devuelven el error real en el body JSON; desde la versión actual se muestra en pantalla.
- Revisa que los **secrets** de Supabase estén bien (`ADMIN_USERNAME`, `ADMIN_PASS`, `ADMIN_TOKEN_SECRET`).
- Los secrets de `admin-auth`, `admin-api` y `admin-worker` deben **coincidir**.

### La sesión se cierra automáticamente
- El token HMAC ha caducado (expiración). Vuelve a iniciar sesión.
- Si caduca al instante: revisa la fecha/hora del sistema y que `ADMIN_TOKEN_SECRET` sea el mismo en todas las functions.

### El admin no puede ejecutar tests del Worker
- Verifica secrets en `admin-worker`: `WORKER_URL`, `WORKER_USER`, `WORKER_PASS`.
- El Worker debe estar accesible y las credenciales válidas (la función inicia sesión con `/login` y cachea la cookie).
- Comprueba conectividad desde el propio panel (badge de salud).

### Error "No conectado" / health checks en rojo
- El panel verifica conectividad con el Worker y Supabase. Si falla:
  1. Abre `https://aemet-supabase-service.alertasmeteo.workers.dev/` directamente: si muestra la pantalla de login del Worker, está vivo (no existe ruta `/health`; cualquier ruta sin sesión devuelve el login). Si no responde, está caído.
  2. Revisa el estado del Worker en el dashboard de Cloudflare (el código está en [`worker/`](worker) de este repo; redespliega desde esa carpeta con `npm run deploy`).

---

## Mapa

### El mapa carga pero no muestra tiles (cuadrícula gris)
- **No usar CARTO basemaps**: ahora exige API key y devuelve tiles de error.
- Fuentes válidas: **OpenStreetMap** (claro) y **Esri Dark Gray Canvas** (oscuro), con su atribución visible.
- Comprueba la conexión de red: los tiles vienen de dominios externos (OSM/Esri), puede ser un bloqueo del navegador o de la red.

### La alerta no se dibuja en el mapa
- El polígono viene de `raw_json.polygon` / `polygons` de Supabase. Si la alerta no tiene polígono, solo aparece el listado (no el área).

---

## Notificaciones push

### No llegan las notificaciones
1. Permiso de notificaciones denegado → el usuario debe permitirlas en el navegador.
2. El `service worker` debe estar registrado (ver `src/sw.ts`).
3. La suscripción se envía al Worker (`WORKER_BASE_URL` en `usePushNotifications.ts`): comprueba que la URL es la correcta y que el Worker está vivo.
4. En producción, las notificaciones solo funcionan en **HTTPS** (o localhost).

### La suscripción no se activa
- Requiere usuario logueado (`userId`); sin sesión no se suscribe.
- En navegadores antiguos sin `PushManager` el estado es `unsupported`.

---

## PWA

### La app no se actualiza tras un deploy
- Estrategia `autoUpdate`: el nuevo SW se activa al refrescar. Cierra todas las pestañas y vuelve a abrir, o desregista el SW desde DevTools → Application → Service Workers.

### "Install app" no aparece
- Requiere: HTTPS, manifest válido, iconos correctos y haber cumplido los criterios de instalabilidad del navegador.

---

## Rendimiento y offline

### Los datos no cargan sin conexión
- Funciona con la caché de `localStorage` (`meteoalerta-alerts-cache`, clave en `alertsCache.ts`). Si está vacía, no hay datos offline previos.

### El geocodificador de CP va lento o falla
- Usa Zippopotam (terceros, gratis). Hay caché local (`meteoalerta-cp-coords`) y 5 peticiones en paralelo. Los fallos también se cachean: si todo falla, prueba más tarde.

---

## Tests y lint

### `npm run test` falla
- Ejecuta el archivo concreto en verbose: `npx vitest run <archivo> --reporter=verbose`.
- Si es `localStorage` contaminado, añade `localStorage.clear()` en `beforeEach`.

### `npm run lint` con errores
- Ejecuta `npm run lint` y corrige; el historial reciente apunta a "lint 0" como objetivo del proyecto.

---

## Diagnóstico rápido

```bash
# Estado del repositorio
git status

# Checks locales (los mismos del CI)
npm run lint
npm run test
npm run build

# Debug en el navegador
# Revisa la pestaña Network/Console en busca de errores de red o variables undefined
```

Si nada funciona: revisa los **Build Logs** de Vercel y los **Logs** de Supabase (Edge Functions y Database) — ahí está el error real.
