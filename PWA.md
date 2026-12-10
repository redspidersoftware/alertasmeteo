# PWA y Notificaciones Push — MeteoAlerta

> Cómo funciona la Progressive Web App, el Service Worker y las notificaciones push.

## Características PWA

- **Instalable** en escritorio y móvil (manifest + iconos + HTTPS).
- **Offline**: app-shell precacheado y alertas cacheadas en `localStorage`.
- **Auto-actualización**: el nuevo Service Worker se activa automáticamente.
- **Notificaciones push** de alertas meteorológicas.

Configuración en [`vite.config.ts`](vite.config.ts) con [`vite-plugin-pwa`](https://vite-pwa-org.netlify.app/).

## Manifest (Web App Manifest)

Definido en `vite.config.ts → VitePWA.manifest`:

| Campo | Valor |
|---|---|
| `name` | MeteoAlerta - Avisos Meteorológicos |
| `short_name` | MeteoAlerta |
| `theme_color` / `background_color` | `#003f87` |
| `display` | `standalone` |
| `orientation` | `portrait` |
| `lang` | `es` |
| `start_url` / `scope` | `/` |
| `categories` | `weather`, `utilities` |

### Iconos

En `public/icons/` (generados con `scripts/generate-icons.cjs`):

```
72, 96, 128, 144, 152, 192, 384, 512 px
```

- `icon-192x192.png` y `icon-512x512.png` incluyen `purpose: 'any maskable'`.

## Service Worker propio (`src/sw.ts`)

Estrategia **`injectManifest`** (no `generateSW`): el manifest lo inyecta vite-plugin-pwa y el SW personalizado vive en `src/sw.ts`.

```ts
VitePWA({
  registerType: 'autoUpdate',
  strategies: 'injectManifest',
  srcDir: 'src',
  filename: 'sw.ts',
  ...
})
```

### Qué hace

1. **Precache con Workbox** (`workbox-precaching`):
   - `precacheAndRoute(__WB_MANIFEST)` — JS/CSS/HTML/ico/svg/woff2 + `icons/icon-192x192.png`.
   - `cleanupOutdatedCaches()` — limpia caches de versiones anteriores.
   - Las **imágenes grandes** (WebP, banner, resto de iconos) se sirven con **HTTP cache**, no precacheadas (ver `injectManifest.globPatterns` y `includeAssets`).
2. **Push**: escucha el evento `push`, parsea el payload JSON y muestra la notificación.
3. **Click**: escucha `notificationclick` → enfoca/abre la ventana en la URL indicada.

### Payload de push esperado

```ts
{
  title?: string;
  body?: string;
  icon?: string;
  badge?: string;
  tag?: string;
  renotify?: boolean;
  data?: { url?: string };
}
```

Si el payload no es JSON válido, se muestra con el texto plano y título por defecto `"MeteoAlerta"`.

> **Nota de tipos**: `src/sw.ts` declara tipos locales (`PushEventLike`, etc.) porque el tsconfig usa la lib `DOM` y `ServiceWorkerGlobalScope` solo existe en `webworker`.

## Suscripción push (frontend)

Hook: [`src/hooks/usePushNotifications.ts`](src/hooks/usePushNotifications.ts)

| Estado (`PushStatus`) | Significado |
|---|---|
| `unsupported` | Navegador sin `serviceWorker`/`PushManager` |
| `denied` | Usuario denegó los permisos |
| `subscribed` | Suscrito activamente |
| `unsubscribed` | Sin suscripción |
| `loading` | Comprobando estado (timeout de 2 s) |

- **Worker base**: `WORKER_BASE_URL = 'https://aemet-supabase-service.alertasmeteo.workers.dev'`.
- `subscribe()`: pide permiso → registra el SW → `pushManager.subscribe()` con `urlBase64ToUint8Array(publicKey)` → envía la suscripción al Worker **con el `userId`** (requiere sesión).
- `unsubscribe()`: elimina la suscripción y avisa al Worker.
- Estado inicial: comprueba suscripción existente en `navigator.serviceWorker.ready`.

### Endpoints del Worker usados

| Endpoint | Método | Uso |
|---|---|---|
| `/api/push-public-key` | GET | Clave pública VAPID para suscribirse |
| `/api/push-subscribe` | POST | Guarda la suscripción (con `userId`) |
| `/api/push-unsubscribe` | POST | Elimina la suscripción |

## Instalación de la app

Hook: [`src/hooks/useInstallPrompt.ts`](src/hooks/useInstallPrompt.ts)

- Captura el evento `beforeinstallprompt` del navegador.
- Expone el prompt de instalación para mostrar un botón "Instalar app" en la UI.
- El usuario puede rechazar; entonces se oculta el botón.

## Requisitos y limitaciones

- **HTTPS obligatorio** en producción (excepto localhost) para SW y push.
- Las notificaciones usan el **icono precacheado** (`icon-192x192.png`).
- **Offline**: sin red se sirve el app-shell + última caché de alertas (`meteoalerta-alerts-cache`).
- Los permisos de notificación se gestionan desde el navegador; si el usuario los bloquea, el estado pasa a `denied` y hay que pedirle que los reactive manualmente.

## Debug

```
DevTools → Application
  ├── Manifest        → comprueba manifest e iconos
  ├── Service Workers → estado, updates, "Unregister"
  └── Cache Storage   → caches de Workbox

DevTools → Console
  → notificaciones: permisos con Notification.permission
```

### Problemas frecuentes

| Problema | Solución |
|---|---|
| No aparece el botón de instalar | HTTPS + manifest correcto + criterios de instalabilidad del navegador |
| No llegan push en producción | Permiso concedido + SW registrado + suscripción enviada al Worker + Worker vivo |
| La app no se actualiza | Cerrar todas las pestañas o desregistrar el SW en DevTools |
| Iconos no se ven | Comprobar rutas en `manifest.icons` y que existen en `public/icons/` |

Ver también: [TROUBLESHOOTING.md](TROUBLESHOOTING.md) y [ARCHITECTURE.md](ARCHITECTURE.md).
