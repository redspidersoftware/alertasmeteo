# Hoja de Ruta — MeteoAlerta

> Planificación de mejoras futuras. Edita este archivo según prioridades y avances.

**Leyenda de estado**: `⬜ Pendiente` · `🔄 En curso` · `✅ Hecho` · `⏸️ Pausado`

---

## Versión actual

- **Versión**: 3.0.6 (`package.json`)
- **Último foco**: panel de administración (refactor, mapa, tests del worker, salud), tarjetas dinámicas, redesign con tokens y dark mode.

---

## Próximos pasos (corto plazo)

- ⬜ Revisar y **limpiar los archivos `*_FIX.md`** → consolidarlos en [TROUBLESHOOTING.md](TROUBLESHOOTING.md) si ya no son necesarios.
- ✅ **README en español** (o bilingüe) + enlaces a toda la documentación nueva. (ver commit `11349fa`)
- ✅ Revisar la **política RLS abierta** (`Allow all auth users to read all profiles`) — eliminada del esquema; el admin usa `admin-api` con Service Role. *(migración: `drop policy if exists ...` en Supabase)*
- ✅ Añadir **CI en GitHub Actions** (lint + test + build en cada PR). Activo en `.github/workflows/ci.yml`.
- ✅ Completar **cobertura de tests** (componentes y hooks principales): 11 archivos / 86 tests — helpers del admin, tema de severidad, hooks (`useDarkMode`, `useModalFocus`) y componentes (`EmptyState`, `Skeleton`, `AnimatedCount`, `ErrorBoundary`).

## Medio plazo

- ⬜ **Manual de usuario del panel de administrador**: guía completa de la pestaña de admin (login, cada una de las 8 pestañas, tests del Worker y del CI, troubleshooting paso a paso). Incluir capturas y flujos tipo "cómo enviar un email de prueba", "cómo importar CP", "qué hacer si el token caduca". Enlazar desde ADMIN.md y README.

- ⬜ **Gestión de incidencias meteorológicas**: historial y evolución de alertas por zona.
- ⬜ **Suscripción por zona/código postal**: avisos de zonas distintas a la del usuario.
- ⬜ **Emails transaccionales**: bienvenida, resumen diario, alertas relevantes (ya hay base con `send-confirmation`).
- ⬜ **Favoritos / alertas guardadas** por usuario.
- ⬜ **Modo widget embebible** (iframe) para sitios de terceros.
- ⬜ **Mejoras de rendimiento**: precarga de tiles, virtualización de listas largas.
- ⬜ **Auditoría de accesibilidad completa** (WCAG 2.1 AA) con herramientas automatizadas.
- ⬜ **Internacionalización completa**: revisar claves de `LanguageProvider` y añadir tests de i18n.

## Largo plazo

- ⬜ App ** nativa** (Capacitor/React Native) reutilizando la lógica de servicios.
- ⬜ **Predicciones** por localidad además de avisos.
- ⬜ Integración con **más fuentes** (MeteoGalicia, AEMET por autonomías…).
- ⬜ **Multi-país** (extendiendo el modelo CAP más allá de España).
- ⬜ Panel admin con **roles** (admin/operador) y 2FA.

---

## Deuda técnica conocida

| Útem | Detalle |
|---|---|
| Enrutado | ~~`App.tsx` usa `window.location.pathname`~~ → **resuelto**: migrado a `react-router-dom` (rutas declarativas, 404, `<Link>`, `useSearchParams`). |
| Política RLS abierta | ~~Cualquier usuario autenticado lee todos los perfiles~~ → **resuelto**: política eliminada del esquema (pendiente ejecutar el `drop policy` en Supabase). |
| Claves con fallback | `src/lib/supabase.ts` tiene URL/keys por defecto hardcodeadas; revisar para producción. |
| Archios `*_FIX.md` | Son notas históricas; migrar lo vigente a TROUBLESHOOTING.md. |
| Worker fuera del repo | El Cloudflare Worker no está en este repositorio; documentar o versionarlo aparte. |
| `dist/` versionado | `dist/` está en `.gitignore`, pero si hay artifacts sueltos, revisar. |

---

## Cómo usar este archivo

1. Mueve un ítem a `🔄 En curso` cuando empieces.
2. Mueve a `✅ Hecho` y anótalo en [CHANGELOG.md](CHANGELOG.md) al terminar.
3. Revisa las prioridades en cada release.
4. Añade "Deuda técnica" en cuanto detectes algo pendiente.
