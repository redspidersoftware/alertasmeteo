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

# Con cobertura
npx vitest run --coverage
```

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
| `src/services/userService.test.ts` | Validaciones de email, teléfono y código postal + lógica de usuario |
| `src/utils/relativeTime.test.ts` | Formato de tiempos relativos ("hace 2 min", etc.) |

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
