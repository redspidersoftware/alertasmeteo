# Panel de Alertas Meteorológicas AEMET 🌦️

[![Desplegar en Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/redspidersoftware/alertasmeteo)

Sistema de monitorización de alertas meteorológicas en tiempo real para España utilizando la API AEMET OpenData.

![Licencia](https://img.shields.io/badge/licencia-MIT-blue.svg)
![React](https://img.shields.io/badge/React-19-blue)
![TypeScript](https://img.shields.io/badge/TypeScript-5-blue)

## Características

- 🗺️ **Mapa interactivo** - Visualiza las alertas en toda España con colores según severidad
- 🔔 **Alertas en tiempo real** - Actualizaciones en vivo desde la API AEMET OpenData
- 🌍 **Bilingüe** - Soporte completo para español e inglés
- 🔐 **Autenticación de usuarios** - Registro e inicio de sesión seguros con Supabase
- 📧 **Verificación por email** - Flujo de verificación de usuarios
- 🎯 **Filtrado inteligente** - Filtra alertas por tipo y severidad
- 📱 **Diseño responsive** - Funciona en escritorio, tablet y móvil

## Stack tecnológico

- **Frontend**: React 19 + TypeScript + Vite
- **Estilos**: TailwindCSS + Framer Motion
- **Base de datos**: Supabase (PostgreSQL)
- **Autenticación**: Supabase Auth
- **Mapas**: React Leaflet
- **API**: AEMET OpenData

## Puesta en marcha

### Requisitos previos

- Node.js 18+
- npm o yarn
- Cuenta en Supabase
- API key de AEMET

### Instalación

1. Clona el repositorio
```bash
git clone https://github.com/redspidersoftware/alertasmeteo.git
cd alertasmeteo
```

2. Instala las dependencias
```bash
npm install
```

3. Configura las variables de entorno
```bash
cp .env.example .env
```

Edita `.env` con tus credenciales:
```
VITE_SUPABASE_URL=tu_url_supabase
VITE_SUPABASE_ANON_KEY=tu_clave_anon_supabase
```
(La API key de AEMET **no va aquí**: vive en los secrets del Worker; la web pide la predicción al endpoint `/api/national-prediction`.)

4. Configura la base de datos de Supabase
   - Ejecuta el SQL de `supabase_schema.sql` en el SQL Editor de Supabase

5. Inicia el servidor de desarrollo
```bash
npm run dev
```

Visita `http://localhost:5173`

## Despliegue

Consulta [DEPLOYMENT.md](DEPLOYMENT.md) para las instrucciones detalladas de despliegue en Vercel o Netlify.

## Estructura del proyecto

```
alertasmeteo/
├── src/
│   ├── components/      # Componentes React
│   ├── context/         # Contextos de React (Auth, Language)
│   ├── services/        # Servicios de API
│   ├── lib/            # Cliente de Supabase
│   └── types/          # Tipos TypeScript
├── public/             # Recursos estáticos
├── supabase_schema.sql # Esquema de la base de datos
└── DEPLOYMENT.md       # Guía de despliegue
```

## 📚 Documentación

| Documento | Contenido |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | Arquitectura, estructura de carpetas y decisiones técnicas |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Flujo de trabajo, convenciones de código y commits |
| [CHANGELOG.md](CHANGELOG.md) | Registro de cambios por versión |
| [ENVIRONMENT.md](ENVIRONMENT.md) | Todas las variables de entorno (frontend y Edge Functions) |
| [API.md](API.md) | Integraciones: AEMET, Supabase, Worker, Edge Functions, mapas |
| [ADMIN.md](ADMIN.md) | Panel de administración `/admin` |
| [MANUAL_ADMIN.md](MANUAL_ADMIN.md) | Manual de usuario del panel de administrador |
| [PWA.md](PWA.md) | PWA, Service Worker y notificaciones push |
| [TESTING.md](TESTING.md) | Guía de tests (Vitest + Testing Library) |
| [SECURITY.md](SECURITY.md) | Seguridad: RLS, tokens HMAC, secrets |
| [TROUBLESHOOTING.md](TROUBLESHOOTING.md) | Errores frecuentes y solución |
| [DEPLOYMENT.md](DEPLOYMENT.md) | Despliegue a Vercel/Netlify |
| [ROADMAP.md](ROADMAP.md) | Hoja de ruta y deuda técnica |

> Las guías puntuales `SUPABASE_FIX.md`, `VERCEL_FIX.md` y `VERCEL_ENV_FIX.md` fueron consolidadas en [TROUBLESHOOTING.md](TROUBLESHOOTING.md).

## Licencia

MIT

## Autor

Red Spider Software
