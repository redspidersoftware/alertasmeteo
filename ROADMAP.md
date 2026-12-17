# Hoja de Ruta — MeteoAlerta

> Planificación de mejoras futuras. Edita este archivo según prioridades y avances.

**Leyenda de estado**: `⬜ Pendiente` · `🔄 En curso` · `✅ Hecho` · `⏸️ Pausado`

---

## Versión actual

- **Versión**: 3.0.6 (`package.json`)
- **Último foco**: enrutado a react-router, estado del CI en el admin, cobertura de tests (97), consolidación de docs y revisión completa del user flow (24 hallazgos catalogados abajo).

---

## Revisión del user flow (2026-12-17) — Críticos

> Hallazgos que impiden completar un flujo. Revisión completa con `archivo:línea` en el informe de la sesión.

- 🔄 **Recuperar contraseña**: "¿Olvidaste tu contraseña?" es `<a href="#">` (`NuevaPage.tsx:627`); `resetPassword()` existe en `AuthContext.tsx:141` pero nadie lo llama. Conectar el flujo (email de reset vía Supabase o Worker).
- ⬜ **Baja de cuenta desde la app**: 0 enlaces a `/unsubscribe` en `src`; la Política de Privacidad promete la baja "en Ajustes" (`NuevaPage.tsx:2639`) pero no existe el control. Añadir entrada en Ajustes (+ avisar que es irreversible).
- ⬜ **Error real en login (usuario y admin)**: `AuthContext.tsx:116` devuelve `false` para cualquier error → "Credenciales incorrectas" también con `Email not confirmed`; el login del admin (`AdminPage.tsx:835`) no usa `extractFnError` y muestra "non-2xx status code" (contradice `ADMIN.md:112`). Mostrar el mensaje real + aviso "revisa tu correo".
- ⬜ **EULA unificado y accesible**: ruta `/eula` huérfana (nadie enlaza) y 2 documentos divergentes (EULA 24-feb vs ToS 23-jun). Unificar contenido y enlazar desde registro/footer.
- ⬜ **Spinner infinito en pestaña Info**: `getNationalPrediction()` → `null` deja "Cargando…" para siempre sin reintento (`NuevaPage.tsx:1422`). Añadir estado de error + botón Reintentar.
- ⬜ **Preferencias que filtran de verdad**: `filteredAlerts = alerts` (`NuevaPage.tsx:407`) — los toggles de severidad/fenómenos se guardan pero no filtran nada; el correo de bienvenida promete "avisos filtrados". Activar el filtrado (o `AlertFilter.tsx`, hoy sin usar) o retirar la promesa.
- ⬜ **`window.alert()` nativo en Ajustes** (`NuevaPage.tsx:399,402`) → sustituir por el toast/notify del resto de la app.

## Revisión del user flow — Altos

- ⬜ **Estado de carga de sesión**: `AuthContext` arranca con `user=null` sin flag → parpadeo de la pantalla de login en cada carga.
- ⬜ **Deep-links de push con 0 alertas**: el efecto sale temprano (`NuevaPage.tsx:227`) → `?alert=`/`?tab=` nunca se procesan ni se limpia la URL.
- ⬜ **"Tu zona" solo es un badge**: no filtra la lista (muestra todas las alertas nacionales); la query a `postal_code_mapping` no maneja error/loading (`NuevaPage.tsx:211-223`).
- ⬜ **Offline global**: sin `navigator.onLine` ni listeners; registro/login/guardar ajustes/push sin manejo de red (solo hay banner de datos cacheados).
- ⬜ **Push**: errores de suscripción silenciosos (`usePushNotifications.ts:92-95`) y **no se re-liga al cambiar de cuenta** (la suscripción queda asociada al usuario anterior en el Worker).
- ⬜ **Admin: test fallido pierde el detalle** — `AdminPage.tsx:246` lanza "Error en la API" descartando `data.text` del Worker; el análisis de las 14 TestCards es inalcanzable.
- ⬜ **Admin: peticiones duplicadas** — auto-refresh sin guardia "en curso" descarga las 38 páginas de CP otra vez (`AdminPage.tsx:450`); buscador global lanza `loadWeather` dos veces (`AdminPage.tsx:1041`).
- ⬜ **Admin: `logout()` incompleto** — deja `meteoalerta-ci-status`, `testSel` y filtros (`wForm`, `lForm`, `postalProgress`…) de la sesión anterior.
- ⬜ **Admin: refrescos solapados y datos caducos** — `refresh()` no comprueba si la anterior carga sigue corriendo; `loaded` nunca caduca al re-entrar en una pestaña.

## Revisión del user flow — Medios

- ⬜ **Perfil con datos falsos**: "Suscripción Premium" y fallback `Carlos Rodríguez / carlos@meteoalerta.es` (`NuevaPage.tsx:1967`); botón de avatar sin `onClick`.
- ⬜ **Teléfono**: el EULA §3 lo exige y ToS §3 dice "en Ajustes", pero el campo no existe en ninguna parte (ni registro ni Ajustes).
- ⬜ **Idioma `en` inalcanzable**: `setLanguage` existe pero ningún componente lo llama.
- ⬜ **Links de compartir hardcodeados** a `alertasmeteo.vercel.app` (`NuevaPage.tsx:460-488`).
- ⬜ **Predicción/contacto**: el formulario de contacto reutiliza `send-confirmation` con footer de baja → quien escribe a soporte recibe un enlace de borrado de cuenta (`send-confirmation/index.ts:111-126`).
- ⬜ **Admin**: `window.open` tras `await` (popup bloqueado en X, `AdminPage.tsx:646`); cron sin confirmación (`AdminPage.tsx:900,2135`); auditoría con carrera y sin `await` (`AdminPage.tsx:510`); importación CSV de CP sin auditar; sin timeout en `invoke` (spinner eterno si una Function se cuelga).
- ⬜ **Admin: errores de carga solo toast** (Alertas `:351`, Notificaciones `:368`, Config `:494`, Mapa `:451`) — en Mapa el fallo muestra "Sin alertas activas" (engañoso); en Config pinta `cfg={}` pareciendo valores reales.
- ⬜ **Admin: `loadWorkerData` sin Loading/Empty** (`AdminPage.tsx:558-610`): selects con "No hay datos disponibles" sin explicar el fallo.
- ⬜ **Borrado de usuario con fallo parcial**: `admin-api/index.ts:112` borra `public.users` antes que `auth.users`; si lo segundo falla → 500 y el cliente muestra error pero la fila ya no existe.
- ⬜ **Código muerto a limpiar**: `AlertFilter.tsx` (sin imports), `public/sw-push.js` (SW duplicado), `resetPassword`/`updatePassword`/`validatePhone` sin consumidor, claves i18n `form.eula*` huérfanas.

## Próximos pasos (corto plazo)

- ✅ Revisar y **limpiar los archivos `*_FIX.md`** → consolidados en [TROUBLESHOOTING.md](TROUBLESHOOTING.md).
- ✅ **README en español** (o bilingüe) + enlaces a toda la documentación nueva. (ver commit `11349fa`)
- ✅ Revisar la **política RLS abierta** (`Allow all auth users to read all profiles`) — eliminada del esquema; el admin usa `admin-api` con Service Role. *(migración: `drop policy if exists ...` en Supabase)*
- ✅ Añadir **CI en GitHub Actions** (lint + test + build en cada PR). Activo en `.github/workflows/ci.yml`.
- ✅ Completar **cobertura de tests** (componentes y hooks principales): 13 archivos / 97 tests.
- ✅ **Arreglar el enrutado** → migrado a `react-router-dom` (rutas declarativas, 404, `<Link>`, `useSearchParams`).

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
| Archivos `*_FIX.md` | ~~Notas históricas~~ → **resuelto**: consolidados en TROUBLESHOOTING.md. |
| Claves con fallback | `src/lib/supabase.ts` tiene URL/keys por defecto hardcodeadas; revisar para producción. |
| Worker fuera del repo | El Cloudflare Worker no está en este repositorio; documentar o versionarlo aparte. |
| `dist/` versionado | `dist/` está en `.gitignore`, pero si hay artifacts sueltos, revisar. |
| **Seguridad: firma HMAC** | `admin-api/index.ts:29` y `admin-worker/index.ts:48` comparan con `===` en vez de `timingSafeEqual` (admin-auth sí lo hace). |
| **Seguridad: link de baja sin caducidad** | `direct-unsubscribe` firma solo `email` → el enlace es válido para siempre y reutilizable, y borra la cuenta entera. Añadir timestamp/nonce. |
| **Seguridad: login admin sin rate-limit** | `admin-auth/index.ts:55` solo tiene 500 ms de delay fijo: sin contador de intentos ni lockout; CORS `*`. |
| **Seguridad: token sin revocación** | El token HMAC (12 h) no se puede invalidar antes de tiempo, ni al pulsar "Salir". |
| **Seguridad: borrado de usuario** | `delete-user` sin protección propia ni log de intentos (solo la password de Supabase). |

---

## Cómo usar este archivo

1. Mueve un ítem a `🔄 En curso` cuando empieces.
2. Mueve a `✅ Hecho` y anótalo en [CHANGELOG.md](CHANGELOG.md) al terminar.
3. Revisa las prioridades en cada release.
4. Añade "Deuda técnica" en cuanto detectes algo pendiente.
