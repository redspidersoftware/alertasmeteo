# Arquitectura del Proyecto — MeteoAlerta

> Documento de referencia sobre cómo está construida la aplicación. Actualízalo cuando cambie la arquitectura.

## Visión general

MeteoAlerta es una SPA (Single Page Application) que muestra avisos meteorológicos de AEMET en tiempo real para España, con mapa interactivo, panel de administración y notificaciones push.

```
┌─────────────────────────────────────────────────────────────────┐
│                        FRONTEND (Vite + React)                  │
│  NuevaPage · /eula · /unsubscribe · /admin                     │
└──────────────┬──────────────────────────────┬───────────────────┘
               │                              │
               ▼                              ▼
┌──────────────────────────┐   ┌──────────────────────────────────┐
│  Supabase                │   │  Cloudflare Worker               │
│  · Auth (registro/login) │   │  aemet-supabase-service          │
│  · Postgres + RLS        │   │  · Ingesta AEMET (cron)          │
│  · Edge Functions (6)    │◄──┤  · Email / Telegram / X          │
│  · Tabla public.users    │   │  · Push notifications            │
└──────────────────────────┘   │  · Tests de servicios            │
                               └──────────────────────────────────┘
```

## Flujo de datos de las alertas

1. El **Cloudflare Worker** consulta la API de AEMET periódicamente (cron) y guarda los avisos en Supabase.
2. El frontend llama a `GET /api/alerts` del Worker (o usa mock si `VITE_USE_MOCK=true`).
3. `src/services/aemet.ts` mapea las filas de Supabase al tipo `WeatherAlert` que consume la UI (severidad AEMET → `red/orange/yellow/green`).
4. `src/services/alertsCache.ts` guarda la última respuesta válida en `localStorage` para mostrar datos sin conexión.

## Estructura de directorios

```
alertasmeteo/
├── src/
│   ├── App.tsx                 # Enrutado con react-router (/, /nueva, /eula, /unsubscribe, /admin, 404→/)
│   ├── main.tsx                # Punto de entrada
│   ├── sw.ts                   # Service Worker propio (Workbox + push)
│   ├── index.css               # Estilos globales / tokens de diseño
│   ├── components/
│   │   ├── NuevaPage.tsx       # Página principal (dashboard de alertas)
│   │   ├── MapView.tsx         # Mapa Leaflet con capas de severidad
│   │   ├── MapControls.tsx     # Controles de mapa (zoom, localizar)
│   │   ├── AlertCard.tsx       # Tarjeta de alerta (lista/detalle)
│   │   ├── AlertDynamics.tsx   # Dinámica temporal de alertas
│   │   ├── AdminPage.tsx       # Panel de administración (/admin)
│   │   ├── AdminMap.tsx        # Mapa compartido del admin
│   │   ├── AdminWidgets.tsx    # Widgets (HealthBadge, gráficos)
│   │   ├── EulaPage.tsx        # EULA (/eula) — lazy
│   │   ├── UnsubscribePage.tsx # Baja de suscripción (/unsubscribe) — lazy
│   │   ├── DonationSection.tsx # Sección de donaciones fija
│   │   ├── ErrorBoundary.tsx   # Frontera de errores
│   │   └── admin/              # Módulos internos del admin
│   │       ├── types.ts        # Tipos + constantes (TOKEN_KEY, pestañas)
│   │       ├── helpers.ts      # Formateo, CSV, severidad, parseo de auditoría
│   │       ├── AdminUi.tsx     # Design system del admin (BTN, Card, inputs…)
│   │       ├── DataTable.tsx   # Tablas ordenables/paginadas
│   │       ├── RecipientPreview.tsx  # Preview de destinatarios
│   │       ├── PostalTools.tsx # Import/export CSV de códigos postales
│   │       ├── TestUi.tsx      # Tarjetas de tests del worker
│   │       └── useTestSelects.ts
│   ├── context/
│   │   ├── AuthContext.tsx     # Sesión de usuario (Supabase Auth)
│   │   ├── LanguageContext.tsx # API de idioma
│   │   └── LanguageProvider.tsx# Proveedor i18n (es/en) + traducciones
│   ├── hooks/
│   │   ├── usePushNotifications.ts # Suscripción push ↔ Worker
│   │   ├── useInstallPrompt.ts     # Instalación PWA
│   │   ├── useDarkMode.ts          # Modo oscuro
│   │   ├── useAlertDynamics.ts     # Cuenta atrás / vigencia de alertas
│   │   └── useModalFocus.ts        # Focus trap en modales (accesibilidad)
│   ├── services/
│   │   ├── aemet.ts            # Cliente de alertas (Worker + mock + mapeo)
│   │   ├── alertsCache.ts      # Caché offline en localStorage
│   │   ├── cpGeocode.ts        # Geocodificación CP → lat/lng (Zippopotam)
│   │   └── userService.ts      # Registro, validaciones, perfil (Supabase)
│   ├── lib/supabase.ts         # Cliente Supabase (singleton)
│   ├── types/index.ts          # Tipos compartidos (CAP, WeatherAlert, etc.)
│   ├── utils/relativeTime.ts   # Tiempos relativos (con test)
│   └── test/setup.ts           # Setup de Vitest (jest-dom)
├── supabase/
│   ├── functions/              # Edge Functions (Deno)
│       ├── admin-auth/         # Login admin → token HMAC firmado
│       ├── admin-api/          # API admin con Service Role (usuarios, stats)
│       ├── admin-worker/       # Proxy admin → Cloudflare Worker (allowlist SSRF)
│       ├── delete-user/        # Borrado de usuario (auth + tabla)
│       ├── send-confirmation/  # Email de confirmación (SMTP + Worker)
│       └── direct-unsubscribe/ # Baja con token HMAC (sin sesión)
│   └── legacy/                 # SQL histórico rescatado (app_config, notification_logs)
├── public/                     # Assets estáticos (icons, manifest, ads.txt…)
├── scripts/
│   ├── optimize-images.mjs     # PNG → WebP con sharp
│   └── generate-icons.cjs      # Generación de iconos PWA
├── worker/                     # Cloudflare Worker (aemet-supabase-service) — deps y deploy propios
│   ├── src/
│   │   ├── index.ts            # Cron AEMET, emails, Telegram, X, push, panel
│   │   └── pages/              # HTML del panel (6 páginas)
│   ├── scripts/
│   │   └── register-telegram-webhook.mjs  # (re)registra el webhook de Telegram
│   ├── wrangler.toml           # Cron */5 + nodejs_compat
│   └── package.json            # npm run dev|check|deploy|tail
├── supabase_schema.sql         # Esquema de BD + políticas RLS
├── vercel.json                 # SPA rewrites
└── vite.config.ts              # Vite + PWA (injectManifest) + chunks
```

## Decisiones clave

| Decisión | Motivo |
|---|---|
| **Enrutado con `react-router-dom`** | Rutas declarativas (`/`, `/nueva` OAuth, `/eula`, `/unsubscribe`, `/admin`), 404 → redirect a `/`, `<Link>` sin reload, scroll-to-top y `useSearchParams` para los deep-links de push. `/eula` y `/unsubscribe` se sirven con `lazy()`. |
| **Service Worker propio (`src/sw.ts`) con `injectManifest`** | Necesitamos listeners de `push` y `notificationclick`; Workbox solo precachea. |
| **Alertas vía Cloudflare Worker, no directamente a AEMET** | Evita exponer la API key en el cliente y problemas de RLS/CORS. |
| **Admin autenticado con token HMAC (`admin-auth`)** | Login simple sin depender de Supabase Auth para el rol admin. Token con expiración verificada en cada Edge Function. |
| **`admin-worker` con allowlist de tests** | Previene SSRF: solo permite passthrough a endpoints de test conocidos. |
| **Caché de alertas y CP en `localStorage`** | Funcionamiento offline y menos llamadas repetidas (geocodificación con 5 workers en paralelo). |
| **Code splitting por chunks (`react-vendor`, `motion`, `supabase`)** | Mejor caché: los vendors cambian menos que la app. |
| **Severidad AEMET → claves internas** | AEMET usa `extreme/severe/moderate/minor`; la UI usa colores `red/orange/yellow/green`. |

## Sistema de diseño

- Tokens semánticos definidos en CSS (`src/index.css`) y usados por Tailwind (`tailwind.config.js`).
- Clases utilitarias reutilizables en la UI: `ui-card`, `ui-input`, `ui-label`, `ui-btn`.
- Modo oscuro completo (auditado) + `useDarkMode`.
- Iconografía: Material Symbols (como texto) + `lucide-react` en el admin.

## PWA y notificaciones

Ver [PWA.md](PWA.md).

## Seguridad

Ver [SECURITY.md](SECURITY.md).

## Variables de entorno

Ver [ENVIRONMENT.md](ENVIRONMENT.md).
