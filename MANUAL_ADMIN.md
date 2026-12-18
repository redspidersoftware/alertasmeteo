# Manual de Usuario — Panel de Administración · MeteoAlerta

> Guía práctica para operar el panel `/admin`: acceso, cada una de las 8 pestañas,
> flujos habituales y solución de problemas.
>
> Para la parte técnica (arquitectura, Edge Functions, secrets, endpoints del Worker) ver [ADMIN.md](ADMIN.md).
> Para errores concretos de despliegue y entorno ver [TROUBLESHOOTING.md](TROUBLESHOOTING.md).

## Índice

1. [Acceso y sesión](#1-acceso-y-sesión)
2. [La cabecera y el comportamiento global](#2-la-cabecera-y-el-comportamiento-global)
3. [Pestaña Panel](#3-pestaña-panel)
4. [Pestaña Alertas](#4-pestaña-alertas)
5. [Pestaña Notificaciones](#5-pestaña-notificaciones)
6. [Pestaña Usuarios](#6-pestaña-usuarios)
7. [Pestaña Códigos Postales](#7-pestaña-códigos-postales)
8. [Pestaña Mapa Alertas](#8-pestaña-mapa-alertas)
9. [Pestaña Configuración](#9-pestaña-configuración)
10. [Pestaña Tests](#10-pestaña-tests)
11. [Flujos paso a paso](#11-flujos-paso-a-paso)
12. [Solución de problemas](#12-solución-de-problemas)

---

## 1. Acceso y sesión

- **URL**: `https://<tu-dominio>/admin` (también desde "← Volver a la app" al pie del panel).
- **Credenciales**: usuario y contraseña configurados como secrets en Supabase
  (`ADMIN_USERNAME`, `ADMIN_PASS`). No hay "recordarme" ni recuperación de contraseña:
  si se olvidan, hay que actualizar los secrets en Supabase Dashboard → Edge Functions → Secrets.
- **Este manual está integrado en el panel**: en la propia pantalla de login hay un enlace
  **"Ver el manual"** y, una vez dentro, el botón **Manual** de la cabecera. Se muestra en un
  visor superpuesto (Escape o **Cerrar** para salir) con este mismo contenido.
- El botón **"Entrar al panel"** muestra un spinner mientras autentica.

### Errores de login posibles

| Mensaje | Causa | Qué hacer |
|---|---|---|
| `Credenciales incorrectas` | Usuario o contraseña mal | Revisar los secrets `ADMIN_USERNAME` / `ADMIN_PASS` |
| `No se pudo conectar con el servidor...` | Edge Function `admin-auth` caída o red | Revisar estado de las functions |
| `Error del relay de Supabase...` | Relay de Supabase no responde | Reintentar en unos minutos |
| `Sesión no válida o caducada...` | Token caducado (o secrets inconsistentes) | Volver a iniciar sesión |

### Caducidad del token

- El token de sesión vive **12 horas** y se guarda en `sessionStorage`:
  sobrevive a un F5, pero **no** a cerrar el navegador (hay que volver a entrar).
- **1 hora antes** de caducar aparece un aviso: *"La sesión del panel caduca en ~1 hora.
  Guarda tu trabajo: podrás volver a entrar con tus credenciales."*
- Al caducar, el panel **cierra la sesión automáticamente** y muestra el motivo en el login.
  Los datos no se pierden: al volver a entrar se recargan.

> En computadoras compartidas, pulsa **"Salir"** al terminar.

---

## 2. La cabecera y el comportamiento global

La cabecera (fijo arriba) contiene:

- **Reloj de Madrid** (HH:MM:SS, se actualiza cada segundo).
- **Buscador global** — placeholder *"Buscar usuario, CP o alerta…"*. A partir de 2 caracteres
  muestra resultados agrupados en **Usuarios**, **Alertas** y **Códigos postales** (máx. 4 por
  grupo). Al pulsar uno: el usuario abre su ficha, la alerta salta a la pestaña Alertas con el
  filtro de zona, el CP abre Códigos Postales con la búsqueda precargada.
  En móvil está tras el icono de búsqueda.
- **Modo claro/oscuro** (icono de sol/luna).
- **Aviso de servicios caídos** (badge rojo *"n caído(s)"*, solo si hay alguno) → lleva al Panel.
- **"Actualizar"** — recarga a la fuerza la pestaña actual (muestra el toast *"Actualizando…"*).
- **"Auto"** — alterna el auto-refresco automático (cada **2 min**, con punto verde pulsante
  cuando está activo). El tooltip indica la última recarga.
- **"Manual"** — abre esta misma guía dentro del panel (visor superpuesto; también hay un
  enlace "Ver el manual" en la pantalla de login).
- **"Salir"** — cierra la sesión y limpia todo el estado (filtros, búsquedas, cachés y selects
  de la pestaña anterior).

### Comportamiento automático

- **Auto-refresco**: recarga la pestaña cada 2 min si la pestaña del navegador está visible.
  Se salta automáticamente cuando: estás escribiendo en un campo, hay un modal abierto,
  estás en **Códigos Postales**, en **Configuración con cambios sin guardar**, o la carga
  anterior sigue en curso. También al recuperar la pestaña (`visibilitychange`).
- **Caché de datos**: cada pestaña guarda sus datos **5 min** (Códigos Postales, 10 min) y al
  re-entrar en una pestaña caducada se recarga sola.
- **Escape** cierra cualquier modal, cajón o diálogo; el foco queda atrapado dentro.
- **Auditoría**: las acciones significativas (borrados, guardar CP, importar CSV, borrar
  registro…) quedan registradas en *Configuración → Actividad del panel* (últimas 100).
- **Toasts**: avisos de éxito, error y aviso (ámbar) arriba a la derecha; se ocultan solos a los ~4 s.

---

## 3. Pestaña Panel

Resumen de un vistazo.

**Banners (cuando procede)**

- *"Datos parciales — n sección(es) no pudo(ron) cargarse"* + botón **Reintentar**.
- *"n servicio(s) caído(s)"* + botón **Probar ahora** (lleva a Tests).
- *"n alerta(s) activa(s) sin códigos postales que la reciban"* + cobertura en % → pulsa
  para revisar el mapeo (lleva a Códigos Postales).

**Tarjetas de estadísticas**: *Alertas activas*, *Usuarios* (con verificados y sparkline de
altas), *Notificaciones* (reparto telegram/email/push, 30 días) y *Previsión diaria* (hora).

**Columna izquierda**

- **Alertas activas** — últimas 6 filas; pulsa una fila o **"Ver todas"** para detalle.
- **Servicios automatizados** — 4 tiles (*Alertas AEMET*, *Resumen Telegram*, *Previsión
  diaria*, *Twitter / X*) con: badge de salud (**OK / Atrasado / Caído / Sin dato**), última
  ejecución, horario, botón **"Probar ahora"** y el resultado inline (✓/✗).
  > Los tests que envían mensajes reales (Telegram, previsión) piden confirmación antes.
- **Tendencias** — notificaciones de 30 días y altas de usuarios por semana.
- **Distribución de alertas activas** — donut por severidad (Extremas/Severas/Moderadas/Leves).

**Columna derecha**: *Actividad reciente* (últimas notificaciones enviadas) con botón
**"Historial"** → pestaña Notificaciones.

---

## 4. Pestaña Alertas

Consulta las alertas de AEMET con filtros.

1. **Filtros**: *Severidad* (Todas/Extrema/Severa/Moderada/Leve), *Estado* (Activas/Archivadas),
   *Zona* (búsqueda parcial: `costa`, `A Mariña`…) y *Máx. resultados* (1–500) → **Buscar**.
2. **Chips de recuento**: Extremas / Severas / Moderadas / Leves / Total.
3. **Lista**: busca dentro del resultado por título, zona o ID; filas en acordeón con
   severidad, zona, *"Expira {fecha}"* (con ⚡ si caduca en <3 h) y *"Recibida hace X"*.
   Al desplegar: descripción, instrucciones, fechas, ID y botón **"Ver quién la recibe"**.
4. **Preview de destinatarios** (modal): zonas tocadas, CP mapeados y usuarios que recibirían
   la alerta; si hay zonas sin CP muestra *"n zona(s) sin ningún código postal"* con botón
   **"Mapear zona"** (abre el formulario de CP con la zona precargada).
5. Paginación: **"Mostrar 20 más"**.
6. Si la carga falla, se muestra un aviso en rojo con el motivo y botón **Reintentar**
   (antes solo salía un toast y la tabla parecía vacía).

---

## 5. Pestaña Notificaciones

Historial de envíos reales.

1. **Filtros**: *Canal* (Todos/Email/Telegram/Push), *Desde*, *Hasta*, *Máx. resultados* → **Buscar**.
2. **Chips**: Email / Telegram / Push / Total.
3. **Tabla** con fecha, canal (badge), destinatario y asunto/alerta; paginada (50 por página)
   y ordenable por columna.
4. Errores de carga: aviso en rojo + **Reintentar**.

---

## 6. Pestaña Usuarios

Listado y ficha de los usuarios registrados.

**Estadísticas**: Usuarios totales / Verificados / Con código postal.

**Herramientas de la tabla**

- Buscador por nombre, email o CP.
- Chips de filtro con recuento en vivo: *Todos*, *Verificados*, *Sin verificar*, *Con CP*, *Sin CP*.
- Filtro por **Provincia** (según el prefijo del CP; si la base de CP no está cargada aparece
  el botón **"Cargar provincias"**).
- **"Limpiar filtros"**, **"Recargar"** y exportación **"CSV"**
  (`usuarios-meteoalerta-AAAA-MM-DD.csv`).
- Errores de carga: aviso en rojo + **Reintentar**.

**Ficha de usuario** (pulsa una fila → cajón lateral)

- Cabecera: nombre, email, badge *✓ Verificado* / *Sin verificar*, CP (o *"sin CP"*).
- Datos: teléfono (si existe en la BD), idioma, alta, preferencias.
- **Zona AEMET y alertas activas**: zona del usuario y sus alertas vigentes. Avisos claros si:
  no tiene CP → *"no recibe alertas por zona"*; el CP no está mapeado → *"no recibiría alertas"*
  (con botón para cargar las zonas); zona tranquila → *"no hay alertas activas"*.
- **Preferencias de notificación** y **Últimas notificaciones** (6).
- Botones: **"Email de prueba"** y **"Push de prueba"** (piden confirmación y muestran el
  resultado inline) y **"Eliminar usuario"** (diálogo de confirmación → auditoría + toast).

---

## 7. Pestaña Códigos Postales

Mantiene el mapeo **CP → zona AEMET** (qué usuarios reciben cada alerta).

**Arriba**: estadísticas (Códigos postales / Zonas AEMET / Provincias) y el bloque
**Importar / exportar CSV** (ver [flujos](#71-importarexportar-csv)).

**Tarjeta "Cobertura de alertas"**

- Chips: **% cubierta** (verde 100, ámbar ≥90, rojo <90), **Sin CP**, **CP inválidos**, **Duplicados**.
- **"Alertas sin ningún CP que las reciba (n)"**: lista hasta 8 alertas activas cuyas zonas no
  tienen CP, con botón **"Mapear CP"** por cada una (abre el formulario con la zona precargada)
  y *"...y n alertas más sin cobertura"*.
- Avisos de **CP con formato inválido** y **CP duplicados** (primeros 12).
- Si la base está incompletada por fallos de descarga: banner *"{n} de 38 páginas fallaron"*
  + **Reintentar**.

**Tarjeta "Zonas AEMET sin ningún CP"** (inventario proactivo)

El problema existe **aunque no haya alerta vigente**: cruza las alertas **activas y archivadas**
de AEMET (hasta 500 de cada tipo) con la base de CP para listar las zonas que AEMET menciona
pero que **no tienen ningún código postal asignado**.

- Chips: **Zonas sin CP**, **Con alertas activas**, **Alertas analizadas**.
- Aviso informativo (ámbar): **"Zonas en la base que AEMET no menciona"** — zonas huérfanas
  que pueden seguir siendo válidas; revísalas de vez en cuando.
- **Tabla** (búsqueda, orden y paginación de 25): zona (con *"0 códigos postales"*), nº de
  **alertas activas** con chip de severidad, **alerta activa** (evento + *Expira {fecha}*, con
  ⚡ si caduca en <3 h) y **última actividad** (fecha de la última vez que AEMET la mencionó).
- Acciones por fila: **"Ver alertas"** (salta a la pestaña Alertas filtrando por esa zona) y
  **"Mapear CP"** (abre el formulario de CP con la zona precargada → completa CP y provincia).
- Botón **"Reanalizar"** (arriba) vuelve a descargar el catálogo; si falla aparece un aviso en
  rojo con **Reintentar**.
- **Aviso automático de zonas nuevas**: cuando aparece una zona sin CP que no estaba en la
  última revisión salta un toast ámbar *"n zona(s) AEMET nueva(s) sin CP…"*, aunque estés en
  otra pestaña (el Panel refresca el inventario con su auto-refresh). La primera revisión no
  avisa: solo deja constancia.

**Tabla "Mapeo Código Postal → Zona AEMET"**

- Buscador por CP, zona o provincia; columnas CP / Zona AEMET / Provincia; paginada (25/pág).
- Acciones por fila: **editar** ✎ y **eliminar** 🗑 (con confirmación y auditoría).
- Botones **"Recargar"** (descarga las 38 páginas) y **"Nuevo"**.

### 7.1 Importar/exportar CSV

- **Exportar**: descarga `codigos-postales-meteoalerta-AAAA-MM-DD.csv` con todas las filas.
- **Importar**: formato `codigo_postal; zona_aemet; provincia` (acepta `;` o `,`, con o sin
  cabecera; CP de 5 dígitos). El import **corrige zonas mal escritas** (normaliza acentos).
  1. Pulsa **Importar** y elige el archivo.
     2. Aparece un aviso: *"Se van a escribir n código(s) postal(es) — los CP existentes con
        otra zona se sobreescribirán. Esta acción no se puede deshacer desde el panel."*
     3. Confirma con **"Importar n"** (o **Cancelar**).
     4. Al terminar: *"{ok} guardados · {unchanged} sin cambios · {failed} fallidos · {total}
        filas leídas"*. La importación queda registrada en la auditoría del panel.

### 7.2 Modal de CP (Nuevo/Editar)

- Campos: **Código postal** (5 dígitos), **Zona AEMET** (desplegable con todas las zonas de la
  base, o *"✎ Escribir una zona que no aparece…"* para teclear una nueva) y **Provincia**.
- Validación: *"Rellena código postal, zona y provincia"*. Éxito: toast *"Código {cp} guardado"*
  + entrada de auditoría.

---

## 8. Pestaña Mapa Alertas

- Chips: **CP con alertas** / **Alertas activas** / **Total CP mapeados**.
- Mapa con un punto por CP que tiene alertas (color = severidad máxima) y leyenda.
  Título: *"{n} de {m} CP localizados · {x} alertas activas · pulsa un punto…"*.
- Controles: **Acercar/Alejar/Mi ubicación**; al cargar aparece *"Geocodificando CP n/m…"*.
- Al pulsar un punto: panel lateral con CP, zona · provincia, sus alertas (con *"Expira {fecha}"*)
  y botón **"Editar este código postal"**.
- Botón **"Nuevo CP"** para dar de alta.
- Si la carga falla: aviso en rojo con el motivo + **Reintentar** (antes aparecía
  "Sin alertas activas", engañoso).

---

## 9. Pestaña Configuración

Parámetros del Worker de notificaciones. **No hay botón global de guardar**: cada bloque tiene
el suyo. Mientras guardas, todos los botones se deshabilitan (*"Guardando…"*) y si algo falla
se revierten los cambios ya escritos.

> Aviso ámbar *"{n} cambio(s) sin guardar"* mientras haya borrador pendiente; con cambios sin
> guardar **no se auto-refresca** la pestaña para no pisarlos.

| Bloque | Qué controla |
|---|---|
| **Previsión Diaria** | Hora de envío (HH:mm) + último envío registrado |
| **Resumen Telegram** | Horas (ej. `9, 17`) y niveles (Rojo/Naranja/Amarillo) del resumen |
| **Autoposting Twitter/X** | Horas de publicación (ej. `8, 20`) |
| **Frecuencia y Rendimiento AEMET** | Intervalo de comprobación (min) y retraso tras error/429 (s) |
| **Soporte y Contacto** | Email de destino de los formularios de contacto (con validación) |
| **Actividad del panel** | Auditoría de las últimas 100 acciones + botón **"Borrar registro"** (con confirmación) |

Si la configuración no se puede cargar **y no hay datos previos**, se muestra un error con
**Reintentar** en lugar del formulario (para no confundir los valores por defecto con los reales).

---

## 10. Pestaña Tests

> ⚠️ Banner de aviso: *"algunos tests envían correos, mensajes de Telegram o notificaciones
> push reales a los usuarios. Úsalos solo cuando necesites verificar el sistema."*
> Los que envían algo real piden confirmación antes (**"Envío real"** / **"Ejecutar cron"**).

### 10.1 Estado del CI (GitHub Actions)

Tarjeta **"Integración Continua (GitHub Actions)"**:

- Última ejecución: nombre, nº, estado (**En verde / Fallo / En curso / En cola / Cancelado…**),
  commit, rama y antigüedad, botón **"Ver ejecución"** (abre GitHub).
- **Pasos de la última ejecución** (aquí aparecen lint, tests y build).
- **Ejecuciones anteriores** (historial).
- Botón **"Actualizar"**; los datos se cachean **5 min** en `sessionStorage`.
- Estados posibles: *"Consultando GitHub Actions…"*, *"Sin ejecuciones"* (el workflow aún no se
  ha ejecutado), límite de la API pública (**60 consultas/hora sin token** → espera o pulsa
  Actualizar) o error de conexión (con aviso de datos no actualizados si hay caché).

### 10.2 Tests del Worker

Se organizan en secciones; cada tarjeta tiene badge, descripción, selects (si aplica) y botón.
El resultado sale **inline** en la tarjeta: cabecera **"✓ Resultado"** / **"✗ Fallo"** con botón
**"Copiar"** y el texto completo en monoespaciado.

| Sección | Tests | Notas |
|---|---|---|
| **Conectividad y Salud** | Cloudflare Worker (`/health`), Base de Datos (Supabase), API OpenData AEMET | El de AEMET distingue clave caducada vs. variable no configurada |
| **Procesamiento de Alertas AEMET** | **Ejecutar Cron** (pide confirmación), Generar Mapa (muestra la imagen), Consultar Alerta (select de alerta) | Sin alertas → *"Ejecuta primero el Cron de AEMET"* |
| **Notificaciones por Email** | Enviar Alerta (select alerta + destinatario), Mapa por Email, Informe Diario | Piden confirmación; necesitan usuarios/alertas en la BD |
| **Telegram y Twitter/X** | Previsión Diaria (Forzar Envío), Resumen de Alertas (Forzar Resumen), Publicar en X | Los dos primeros envían al canal real; X abre la ventana de publicación (si el navegador bloquea el popup, se ofrece el texto para copiar) |
| **Notificaciones Push** | Push de Alerta (select usuario + alerta) | Envío real → confirmación |
| **Predicción Nacional** | Texto en vivo + **"Actualizar predicción"** | Estados: "Cargando...", "Sin datos" o "Error cargando la predicción nacional" |

Si falla la carga inicial de datos (alertas/usuarios/predicción), aparece un banner de error
con **Reintentar** en lugar de selects con *"No hay datos disponibles"* sin explicación.

---

## 11. Flujos paso a paso

### 11.1 Cómo enviar un email de prueba

**Opción A — desde la ficha de un usuario:**

1. Pestaña **Usuarios** → pulsa la fila del usuario.
2. En el cajón, botón **"Email de prueba"**.
3. Confirma: *"Se enviará una alerta de prueba por email a {email}. ¿Continuar?"* → **Enviar**.
4. El resultado aparece inline: **"Email: ✓ …"** o **"Email: ✗ …"** con el motivo.

**Opción B — desde Tests (con alerta concreta):**

1. Pestaña **Tests** → sección **Notificaciones por Email** → tarjeta **"Enviar Alerta"**.
2. Elige **Seleccionar Alerta** y **Destinatario** (los selects se preseleccionan solos).
3. **"Enviar Email"** → confirma → resultado inline.

Otras variantes en la misma sección: **"Mapa por Email"** y **"Informe Diario"**.

### 11.2 Cómo importar códigos postales (CSV)

1. Pestaña **Códigos Postales** → bloque **Importar / exportar CSV**.
2. Prepara un CSV con `codigo_postal; zona_aemet; provincia` (o exporta primero el actual
   para ver el formato).
3. Pulsa **"Importar"** y selecciona el archivo.
4. Revisa el aviso de sobrescritura → **"Importar n"**.
5. Espera a *"...guardados · ... sin cambios · ... fallidos"*; si hay fallidos, corrige esas
   filas y repite solo esas.

> Alternativa manual: botón **"Nuevo"** en la tabla, o **"Mapear CP"** desde la tarjeta de
> cobertura (para zonas que no reciben alertas).

### 11.3 Qué hacer si el token caduca

1. Verás el motivo en pantalla de login (*"Sesión no válida o caducada"*). Es normal a las 12 h.
2. Vuelve a entrar con tus credenciales de admin.
3. El panel arranca en **Panel** y recarga los datos de cada pestaña bajo demanda (caché de
   5 min): no has perdido nada, salvo un borrador sin guardar en **Configuración**
   (si tenías cambios sin guardar, se avisaba con el badge ámbar antes).

### 11.4 Cómo verificar el estado del CI

1. Pestaña **Tests** → tarjeta **"Integración Continua"**.
2. Mira el estado de la última ejecución y sus pasos (lint / test / build).
3. **"Actualizar"** fuerza la consulta (recuerda: la API pública permite ~60/h sin token;
   la tarjeta cachea 5 min).

### 11.5 Cómo probar un servicio automatizado

1. Pestaña **Panel** → tarjeta **Servicios automatizados**.
2. **"Probar ahora"** en el tile correspondiente.
3. Si envía algo real (Telegram, previsión) aparece confirmación antes.
4. El resultado sale inline (✓/✗) bajo el botón; para más detalle, la pestaña **Tests**.

### 11.6 Cómo revisar y cerrar zonas AEMET sin CP

1. Pestaña **Códigos Postales** → tarjeta **"Zonas AEMET sin ningún CP"** (se analiza sola al
   entrar; el inventario cubre alertas activas **y** archivadas).
2. Mira los chips: **Zonas sin CP** (total), **Con alertas activas** (lo urgente) y
   **Alertas analizadas**.
3. Ordena por **Activas** y revisa primero las que llevan chip de severidad: son zonas con
   alertas vigentes que **nadie está recibiendo**.
4. Por fila:
   - **"Ver alertas"** → comprueba qué está pasando en esa zona (filtra la pestaña Alertas).
   - **"Mapear CP"** → rellena **Código postal**, **Zona AEMET** (ya precargada) y
     **Provincia** → **Guardar**. Repite con todos los CP de esa zona o provincia.
5. Al terminar, pulsa **"Reanalizar"**: la zona cerrada debe desaparecer de la lista.
6. El toast ámbar *"n zona(s) AEMET nueva(s) sin CP…"* te avisa en cualquier pestaña cuando
   AEMET empiece a mencionar una zona que todavía no tiene CP (la primera revisión solo deja
   constancia, sin avisar).
7. El aviso informativo *"Zonas en la base que AEMET no menciona"* señala posibles zonas
   obsoletas en la base: no bloquean alertas, pero conviene revisarlas de vez en cuando.

---

## 12. Solución de problemas

| Síntoma | Causa probable | Solución |
|---|---|---|
| *"Credenciales incorrectas"* | Secrets `ADMIN_USERNAME`/`ADMIN_PASS` incorrectos | Revisarlos en Supabase Dashboard → Secrets |
| Login cierra solo con *"Sesión no válida…"* | Token de 12 h caducado | Volver a entrar (normal) |
| Toast *"La sesión caduca en ~1 hora"* | Llevas ~11 h dentro | Guarda el trabajo y re-entra pronto |
| *"La petición tardó demasiado (30 s)…"* | Una Edge Function está colgada | Reintentar; si persiste, revisar logs de la function en Supabase |
| Errores *"non-2xx status code"* | Resumen genérico de Supabase | El panel muestra ahora el motivo real del body; si llega genérico, revisar logs |
| Banner rojo de error en Alertas/Notificaciones/Mapa/Config/Tests | Fallo de red o Worker/Function caído | Botón **Reintentar** del propio banner |
| *"n de 38 páginas fallaron"* en Códigos Postales | Descarga parcial de la base de CP | **Reintentar** del banner (base de 10 min de caché) |
| Toast ámbar *"n zona(s) AEMET nueva(s) sin CP"* | AEMET ha empezado a emitir alertas en una zona sin CP mapeado | Códigos Postales → tarjeta "Zonas AEMET sin ningún CP" → **Mapear CP** |
| CI: *"Límite de peticiones de GitHub alcanzado (60/h)"* | Muchas consultas sin token | Esperar unos minutos o pulsar **Actualizar** |
| *"Sin ejecuciones"* en el CI | El workflow aún no corrió en GitHub | Comprobar `.github/workflows/ci.yml` y la rama |
| Pestaña Tests con selects *"No hay datos disponibles"* + banner | No hay alertas/usuarios o la BD no responde | **Reintentar**; si no hay datos, ejecuta primero el **Cron** |
| Mapa vacío tras un error | Falló la carga de alertas activas | Verá el aviso de error con **Reintentar** (ya no se muestra "Sin alertas activas" como si todo estuviera bien) |
| X: *"El navegador bloqueó la ventana…"* | Popup no permitido | Copia el texto del resultado y publícalo a mano |
| El auto-refresco "no refresca" | Se salta con modal abierto, escribiendo, en Config con cambios sin guardar o con una carga en curso | Cierra el modal / guarda / espera; o pulsa **"Actualizar"** |

### Seguridad recordatorio

- Secrets **nunca** en el repo: solo en Supabase Dashboard → Edge Functions → Secrets.
- El token no se puede invalidar antes de tiempo (vive 12 h): cierra sesión en equipos compartidos.
- Todas las acciones de borrado piden confirmación y quedan en la auditoría
  (*Configuración → Actividad del panel*).

---

## Enlaces relacionados

- [ADMIN.md](ADMIN.md) — arquitectura técnica del panel (Edge Functions, secrets, allowlist del Worker).
- [TROUBLESHOOTING.md](TROUBLESHOOTING.md) — errores de entorno y despliegue.
- [SECURITY.md](SECURITY.md) — modelo de seguridad (tokens HMAC, RLS).
- [ROADMAP.md](ROADMAP.md) — mejoras previstas para el panel.
