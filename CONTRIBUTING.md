# Guía de Contribución — MeteoAlerta

> Cómo trabajar en el proyecto: convenciones, flujo de trabajo y checklist antes de enviar cambios.

## Requisitos previos

- **Node.js 18+**
- npm
- Cuenta en [Supabase](https://supabase.com) (solo para backend)
- API key de [AEMET OpenData](https://opendata.aemet.es/)

## Puesta en marcha

```bash
# 1. Clonar
git clone https://github.com/redspidersoftware/alertasmeteo.git
cd alertasmeteo

# 2. Instalar dependencias
npm install

# 3. Variables de entorno
cp .env.example .env
# Edita .env con tus credenciales (ver ENVIRONMENT.md)

# 4. Base de datos (solo la primera vez)
# Aplica en orden los scripts de supabase/migrations/ (ver supabase/migrations/README.md)

# 5. Servidor de desarrollo
npm run dev
```

Visita `http://localhost:5173`.

## Comandos disponibles

| Comando | Descripción |
|---|---|
| `npm run dev` | Servidor de desarrollo con hot reload |
| `npm run build` | Build de producción (`tsc -b && vite build`) |
| `npm run lint` | Lint con ESLint |
| `npm run test` | Tests con Vitest (una pasada) |
| `npm run test:coverage` | Tests con cobertura y umbral ≥ 60 % en `src/services` y `src/context` |
| `npm run preview` | Previsualizar el build de producción |
| `npm run images` | Optimizar imágenes PNG → WebP (sharp) |

## Flujo de trabajo

1. **Crea una rama** a partir de `main`:
   ```bash
   git checkout -b feat/mi-cambio
   ```
2. **Haz cambios pequeños y enfocados** — un tema por PR.
3. **Ejecuta los checks** antes de hacer commit:
   ```bash
   npm run lint
   npm run test:coverage
   npm run build
   ```

   Para cambios en el Worker o en Edge Functions, ejecuta también `npm test` / `npm run lint` / `npm run typecheck` en `worker/` y `deno lint` / `deno check` en `supabase/functions/`.
4. **Commit con convención** (ver siguiente sección).
5. **Abre un Pull Request** describiendo el qué y el porqué.

## Convención de commits

Usamos [Conventional Commits](https://www.conventionalcommits.org/):

```
<tipo>(<alcance>): <descripción corta en presente>

tipos:
  feat     → nueva funcionalidad
  fix      → corrección de bug
  docs     → solo documentación
  style    → formato sin cambio de lógica
  refactor → reestructuración sin cambio de comportamiento
  test     → añadir o corregir tests
  chore    → tareas de mantenimiento (deps, scripts, build)
```

Ejemplos reales del historial del proyecto:

```
feat(admin): panel con 7 secciones e interfaz renovada
fix: tiles de mapa sin API key (OSM claro, Esri Dark Gray Canvas)
docs: añadir guía de arquitectura
```

## Convenciones de código

- **Idioma**: comentarios y strings de UI en **español** (la app es bilingüe es/en, ver `LanguageProvider`).
- **TypeScript estricto**: sin `any` salvo justificación; usa tipos de `src/types/index.ts`.
- **Componentes**: funciones con hooks; los pesados se cargan con `lazy()` en `App.tsx`.
- **Estilos**: Tailwind + tokens semánticos del sistema de diseño; no colores hardcodeados.
- **Accesibilidad (WCAG 2.1 AA)**: foco visible, `aria-*`, focus trap en modales (`useModalFocus`), respeto a `prefers-reduced-motion`, etiquetas en todos los campos y tests con axe-core (`src/test/a11y.test.tsx`).
- **Servicios**: la lógica de red vive en `src/services/`, no en los componentes.

## Tests

- Coloca los tests junto al código: `miModulo.test.ts` en el mismo directorio.
- Framework: **Vitest** + Testing Library (`jsdom`).
- Setup compartido en `src/test/setup.ts`.
- Incluye test para: utilidades puras, validaciones, parsers y hooks con lógica.

```bash
npm run test
```

## Estructura de una PR

```markdown
## Qué hace
Breve descripción del cambio.

## Por qué
Problema que resuelve o mejora que aporta.

## Cómo se prueba
Pasos para verificar manualmente.

## Checklist
- [ ] `npm run lint` sin errores
- [ ] `npm run test` en verde
- [ ] `npm run build` correcto
- [ ] Documentación actualizada si aplica
```

## Despliegue

El despliegue a producción es automático desde `main` (Vercel). Ver [DEPLOYMENT.md](DEPLOYMENT.md).

## Preguntas

Si algo no está claro, abre un issue con la etiqueta `question` o revisa [ARCHITECTURE.md](ARCHITECTURE.md).
