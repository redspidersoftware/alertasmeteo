# MeteoAlerta 🌦️

[![Desplegar en Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/redspidersoftware/alertasmeteo)

Sistema de monitorización de alertas meteorológicas en tiempo real para España usando los avisos CAP de AEMET OpenData.

![Licencia](https://img.shields.io/badge/licencia-MIT-blue.svg)
![React](https://img.shields.io/badge/React-19-blue)
![TypeScript](https://img.shields.io/badge/TypeScript-5-blue)

## Estado y hoja de ruta

La fuente de verdad del estado del proyecto es **[ROADMAP.md](ROADMAP.md)** (pendientes priorizados y deuda técnica) junto con [CHANGELOG.md](CHANGELOG.md) (lo ya entregado).

- **Versión actual**: 3.1.0 (`package.json`)
- **En producción**: frontend en Vercel, Worker en Cloudflare, Edge Functions y base de datos en Supabase.
- **Seguridad**: RLS cerrada en las tablas sensibles, tokens HMAC con caducidad y revocación, rate-limit en login y endpoints críticos.
- **Base de datos**: esquema versionado en [`supabase/migrations/`](supabase/migrations/README.md) (aplicado y verificado en producción el 2026-12-28).
- **Próximo foco**: ver los ítems `P1`/`P2` de la sección *Pendientes priorizados* del roadmap.

## Características

- 🗺️ **Mapa interactivo** — visualiza las alertas en toda España con colores según severidad (Leaflet).
- 🔔 **Alertas en tiempo real** — actualización periódica desde el feed CAP de AEMET a través del Worker (la API key no llega al navegador).
- 📧 **Verificación por email** y recuperación de contraseña.
- 🎯 **Filtrado por preferencias** — severidad y fenómeno, más filtro "Mi zona" por código postal.
- 📱 **PWA** — instalable, con service worker y notificaciones push.
- ✈️ **Notificaciones multicanal** — email, push, Telegram y resumen diario.
- 🛠️ **Panel de administración** (`/admin`) con tests del Worker, auditoría, gestión de CP y usuarios.
- 🌐 **Interfaz en español** — la internacionalización completa está planificada en el roadmap.
- ♿ **Accesibilidad y modo oscuro** — auditoría WCAG 2.1 AA (axe-core en tests, navegación por teclado, contraste y modo oscuro).

## Stack tecnológico

- **Frontend**: React 19 + TypeScript + Vite + TailwindCSS + Framer Motion
- **Mapas**: React Leaflet
- **Backend**: Supabase (PostgreSQL + Auth + Edge Functions) y Cloudflare Worker
- **Fuente de datos**: AEMET OpenData (avisos CAP y predicción nacional), consumida solo desde el Worker
- **Tests**: Vitest + Testing Library

## Puesta en marcha

### Requisitos previos

- Node.js 22+ (el CI usa Node 22)
- npm
- Cuenta y proyecto de Supabase
- Cuenta de Cloudflare (para el Worker)
- API key de AEMET OpenData (solo para los secrets del Worker)

### Instalación

1. Clona el repositorio e instala las dependencias:
```bash
git clone https://github.com/redspidersoftware/alertasmeteo.git
cd alertasmeteo
npm install
```

2. Configura las variables de entorno del frontend:
```bash
cp .env.example .env.local
```
Edita `.env.local` con los valores públicos de tu proyecto:
```
VITE_SUPABASE_URL=tu_url_supabase
VITE_SUPABASE_ANON_KEY=tu_clave_anon_supabase
```
La API key de AEMET **no va en el frontend**: vive en los secrets del Worker y la web pide la predicción a `GET /api/national-prediction`. Todas las variables están documentadas en [ENVIRONMENT.md](ENVIRONMENT.md).

3. Prepara la base de datos aplicando, en orden, los scripts de [`supabase/migrations/`](supabase/migrations/README.md) en el SQL Editor de Supabase (o con la CLI enlazada).

4. Despliega las Edge Functions de `supabase/functions/` y el Worker de `worker/` (`npm run deploy` dentro de `worker/`).

5. Inicia el servidor de desarrollo:
```bash
npm run dev
```
Visita `http://localhost:5173`.

### Scripts útiles

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Typecheck + build de producción (falla si faltan las variables de Supabase) |
| `npm run lint` | ESLint (el CI exige 0 warnings) |
| `npm test` | Tests con Vitest (una pasada) |
| `npm run test:coverage` | Tests con cobertura y umbral 60 % en `services`/`context` (lo exige el CI) |
| `npm run images` | Optimiza imágenes con Sharp |

## Despliegue

Consulta [DEPLOYMENT.md](DEPLOYMENT.md) para Vercel/Netlify y [supabase/migrations/README.md](supabase/migrations/README.md) para la base de datos. El Worker se despliega aparte con `npm run deploy` desde `worker/`.

## Estructura del proyecto

```
alertasmeteo/
├── src/
│   ├── components/      # Componentes React (NuevaPage, AdminPage, AlertCard, mapa…)
│   ├── context/         # AuthContext, LanguageProvider
│   ├── hooks/           # useAlertDynamics, usePushNotifications, useOnlineStatus…
│   ├── services/        # aemet, alertFilter, alertsCache, userService
│   ├── lib/             # Cliente de Supabase
│   ├── theme/           # Tokens de severidad y admin
│   └── types/           # Tipos TypeScript
├── worker/              # Cloudflare Worker (cron, notificaciones, panel legado)
├── supabase/
│   ├── functions/       # Edge Functions (Deno) + _shared/
│   └── migrations/      # Esquema SQL versionado (0001…0004)
├── public/              # Recursos estáticos e iconos PWA
├── .github/workflows/   # CI (lint, test+cobertura, audit, build, Worker y Edge Functions)
└── docs *.md            # Documentación del proyecto
```

## 📚 Documentación

| Documento | Contenido |
|---|---|
| **[ROADMAP.md](ROADMAP.md)** | **Prioridades vigentes, pendientes y deuda técnica (empieza aquí)** |
| [CHANGELOG.md](CHANGELOG.md) | Registro de cambios por versión |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Arquitectura y decisiones técnicas |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Flujo de trabajo y convenciones |
| [ENVIRONMENT.md](ENVIRONMENT.md) | Variables de entorno (frontend, Edge Functions, Worker) |
| [API.md](API.md) | Integraciones: AEMET, Supabase, Worker, Edge Functions |
| [ADMIN.md](ADMIN.md) | Panel de administración `/admin` |
| [MANUAL_ADMIN.md](MANUAL_ADMIN.md) | Manual de usuario del panel de administradores |
| [PWA.md](PWA.md) | PWA, Service Worker y notificaciones push |
| [TESTING.md](TESTING.md) | Guía de tests (Vitest + Testing Library) |
| [SECURITY.md](SECURITY.md) | RLS, tokens HMAC, secrets |
| [TROUBLESHOOTING.md](TROUBLESHOOTING.md) | Errores frecuentes y solución |
| [DEPLOYMENT.md](DEPLOYMENT.md) | Despliegue a Vercel/Netlify |
| [supabase/migrations/README.md](supabase/migrations/README.md) | Orden y verificación de las migraciones SQL |

## Licencia

MIT

## Autor

Red Spider Software
