# Guía de Pruebas — MeteoAlerta

> Cómo escribir, ejecutar y mantener los tests del proyecto.

## Stack

- **Framework**: [Vitest](https://vitest.dev/) (nativo de Vite)
- **Entorno**: `jsdom` (simula el DOM en Node)
- **Testing Library**: `@testing-library/react` + `@testing-library/jest-dom`
- **Configuración**: [`vitest.config.ts`](vitest.config.ts)
- **Setup global**: [`src/test/setup.ts`](src/test/setup.ts)

## Ejecutar tests

```bash
# Todos los tests (una pasada)
npm run test

# En modo watch (desarrollo)
npx vitest

# Un archivo concreto
npx vitest run src/services/alertsCache.test.ts

# Con cobertura (umbral en src/services y src/context)
npm run test:coverage

# Tests del Worker (Cloudflare Workers)
cd worker && npm test
```

## Cobertura

- Proveedor: `@vitest/coverage-v8` (configurado en [`vitest.config.ts`](vitest.config.ts)).
- Se mide `src/services/**` y `src/context/**` con un **umbral mínimo del 60 % de líneas** (global y por carpeta). Si baja, `npm test -- --coverage` falla.
- El CI ejecuta `npm test -- --coverage` en cada push/PR; el último dato es **95,80 %** de líneas conjunto (99,48 % en `services`, 88,17 % en `context`).

## Convención de ubicación

Los tests viven **junto al código** que prueban, con el sufijo `.test.ts` / `.test.tsx`:

```
src/
├── services/
│   ├── alertsCache.ts
│   ├── alertsCache.test.ts      ✅
│   ├── userService.ts
│   └── userService.test.ts      ✅
├── utils/
│   ├── relativeTime.ts
│   └── relativeTime.test.ts     ✅
```

Solo se detectan archivos `src/**/*.{test,ts,tsx}` (ver `include` en `vitest.config.ts`).

## Tests existentes

| Archivo | Qué prueba |
|---|---|
| `src/services/alertsCache.test.ts` | Guardado/carga/validez de la caché de alertas en `localStorage` |
| `src/services/aemet.test.ts` | Fetch y normalización de avisos AEMET, caché y modo mock |
| `src/services/cpGeocode.test.ts` | Geocodificación de códigos postales y manejo de fallos |
| `src/services/userService.test.ts` | Validaciones de email y código postal + perfil de usuario (Supabase mockeado) |
| `src/context/AuthContext.test.tsx` | Sesión, login/registro/logout y recuperación de contraseña |
| `src/components/AlertCard.test.tsx` | Datos de alerta, expansión/colapso y modo tooltip |
| `src/components/UnsubscribePage.test.tsx` | Baja con email/contraseña y enlace directo, errores y visibilidad |
| `src/components/NuevaPage.test.tsx` | Flujos login/registro/recuperación, pestañas y aviso offline |
| `src/utils/relativeTime.test.ts` | Formato de tiempos relativos ("hace 2 min", etc.) |
| `src/test/a11y.test.tsx` | Auditoría WCAG 2.1 AA con axe-core sobre componentes clave y navegación por teclado |

El Worker mantiene su propia suite en `worker/test/` (rutas, cron, deduplicación, fechas, errores, auth/sesiones y severidad).

## Cómo escribir un test

### Utilidad pura

```ts
import { describe, it, expect } from 'vitest';
import { miFuncion } from './miFuncion';

describe('miFuncion', () => {
  it('devuelve el valor esperado', () => {
    expect(miFuncion('entrada')).toBe('salida');
  });
});
```

### Componente React

```tsx
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MiComponente } from './MiComponente';

describe('MiComponente', () => {
  it('muestra el título', () => {
    render(<MiComponente titulo="Hola" />);
    expect(screen.getByText('Hola')).toBeInTheDocument();
  });
});
```

### Servicio con `localStorage`

El entorno `jsdom` provee `localStorage` real por test. Para aislamiento, limpia entre tests:

```ts
beforeEach(() => {
  localStorage.clear();
});
```

## Qué debe tener test

Prioriza, por orden:

1. **Utilidades puras** (formateo, parseo, validaciones) — baratas y de alto valor.
2. **Lógica de servicios** (caché, transformación de datos, mapeo de severidades).
3. **Hooks con estado** (con `renderHook` de Testing Library).
4. **Componentes críticos** (filtros, formularios de registro).

No hace falta testear: componentes puramente visuales, estilos Tailwind, o código de terceros.

## Checklist antes de un PR

- [ ] `npm run test` en verde (sin tests nuevos fallidos)
- [ ] Los tests no dependen del orden de ejecución
- [ ] No hay `localStorage` contaminado entre tests (`localStorage.clear()`)
- [ ] No se usan timeouts largos ni `await` de red real (mockea `fetch`/`axios`)
- [ ] Los nombres de test describen el comportamiento, no la implementación

## Depuración

```bash
# Ver logs de los tests
npx vitest run --reporter=verbose

# Test en concreto, en watch
npx vitest src/services/userService.test.ts
```

Si un test de componente falla por falta de matchers, asegúrate de que `src/test/setup.ts` importa `@testing-library/jest-dom`.
