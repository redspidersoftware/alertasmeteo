# Migraciones SQL — MeteoAlerta

> Cierre de los 4 pendientes de **base de datos** de la [revisión integral del 2026-12-22](../../ROADMAP.md). Preparado el 2026-12-27 y **ejecutado y verificado en producción el 2026-12-28**.
>
> Los scripts se aplicaron con la CLI enlazada (`npx supabase db query --linked -f <fichero>`) contra el proyecto `iabbabzszkxscykskmex`. También se pueden pegar a mano, en orden, en el SQL Editor de Supabase (Dashboard → SQL Editor → New query → Run). El prefijo numérico marca el orden.

## Orden de ejecución

| # | Fichero | Qué hace | Estado |
|---|---------|----------|--------|
| 1 | `0001_esquema_base.sql` | **Baseline del esquema real**: crea con `if not exists` lo que falta (tablas huérfanas `postal_code_mapping`, `push_subscriptions`, `weather_alerts` y las columnas `users.telegram_chat_id`/`daily_forecast`), normaliza políticas RLS y cierra con `revoke` lo ya cerrado en producción. | ✅ Ejecutado y contrastado con producción (tipos/defaults corregidos) |
| 2 | `0002_indice_dedup_notification_logs.sql` | Verifica qué definición de `idx_notification_logs_dedup` está viva, limpia duplicados si los hubiera y **unifica** el índice con la forma que espera el Worker `(user_id, type, alert_id)`, más un índice complementario para las filas sin `user_id` (resumen de Telegram al admin). | ✅ Ejecutado y verificado |
| 3 | `0003_indices_users_y_app_config.sql` | Añade el índice que faltaba en `users.postal_code` (el cron lo consulta en cada ejecución) y elimina `idx_app_config_key` (redundante con el `UNIQUE` de `key`). | ✅ Ejecutado y verificado |
| 4 | `0004_app_config_value_a_text.sql` | Convierte `app_config.value` de `jsonb` a `text` y normaliza el doble codificado (opción «columna text» elegida). | ✅ Ejecutado y verificado |

## Resultado de la verificación (2026-12-28)

1. **0001** — el esquema real se contrastó con `information_schema.columns` y `pg_indexes`. El baseline se corrigió para reflejar producción:
   - `weather_alerts`: `sent`, `effective` y `expires` son `timestamptz`; `event`, `severity` y `area_desc` admiten `NULL`.
   - `users.daily_forecast`: default `true`.
   - Se eliminó la política duplicada antigua `lectura publica de zonas` de `postal_code_mapping` (queda solo `Lectura pública del mapeo CP`).
   - Comprobado con la **clave anónima** del frontend: `app_config`, `notification_logs`, `push_subscriptions` y `weather_alerts` → **401 (42501)**; `postal_code_mapping` SELECT → **200**; INSERT → **401 (42501)**.
2. **0002** — el «ANTES» confirmó que ya estaba viva la definición canónica `(user_id, type, alert_id) WHERE user_id IS NOT NULL AND alert_id IS NOT NULL`. Tras el script existen `idx_notification_logs_dedup` (canónico) e `idx_notification_logs_dedup_sin_usuario` (`(type, recipient, alert_id) WHERE alert_id IS NOT NULL AND user_id IS NULL`).
3. **0003** — `idx_users_postal_code` presente sobre `users(postal_code)`; `idx_app_config_key` eliminado (se mantiene `app_config_key_key` del `UNIQUE`).
4. **0004** — `app_config.value` es `text`; 25 filas, 0 con comillas envolventes. Se limpiaron 2 valores que estaban doblemente codificados (`last_telegram_report_time`, `last_daily_summary_date`). El script incluye un `update` idempotente que quita esas comillas en futuras ejecuciones.

## Generar y probar un dump real (baseline `0001`)

**Estado**: pendiente de ejecución manual. El entorno de desarrollo no tenía Docker/Podman, y `npx supabase db dump --linked` lo exige; por eso `0001` sigue siendo una reconstrucción SQL verificada contra producción (columnas, tipos, defaults, índices y RLS) pero no un `pg_dump`.

### 1. Generar el dump de producción

Con Docker/Podman disponible y el proyecto enlazado (`npx supabase link --project-ref iabbabzszkxscykskmex`):

```bash
mkdir -p supabase/dumps
npx supabase db dump --linked --schema public --file supabase/dumps/produccion_public.sql
# Solo datos de configuración (opcional; evita copiar PII de users):
# npx supabase db dump --linked --data-only --schema public \
#   --exclude users --exclude push_subscriptions --exclude notification_logs \
#   --file supabase/dumps/produccion_config_datos.sql
```

Alternativa sin CLI de Supabase, con `pg_dump` cliente (v15+) y la cadena de conexión del Dashboard (Settings → Database → Connection string → URI, usuario `postgres`):

```bash
pg_dump --schema-only --schema=public --no-owner --no-privileges \
  "postgresql://postgres:<PASSWORD>@db.iabbabzszkxscykskmex.supabase.co:5432/postgres" \
  > supabase/dumps/produccion_public.sql
```

Alternativa sin Docker usando el SQL Editor de Supabase: ejecutar las consultas de `information_schema.columns` y `pg_indexes` que aparecen abajo, guardar la salida y adjuntarla como evidencia junto al dump.

> Los dumps contienen nombres y datos reales: **no se suben a Git** (guardar en `supabase/dumps/`, que debe quedar fuera del repo) ni se comparten por canales públicos.

### 2. Contrastar el dump con `0001`

Sobre el dump generado, comprobar que las 6 tablas públicas (`users`, `weather_alerts`, `postal_code_mapping`, `push_subscriptions`, `notification_logs`, `app_config`) y sus columnas/tipos/defaults/índices/RLS coinciden con `0001_esquema_base.sql`:

```sql
select table_name, column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public'
order by table_name, ordinal_position;

select indexdef from pg_indexes where schemaname = 'public' order by indexname;
```

Si el dump revela diferencias, corregir `0001_esquema_base.sql` (y registrar el cambio en `CHANGELOG.md`) antes de dar el baseline por definitivo.

### 3. Probar una restauración completa desde cero

1. Crear un proyecto Supabase de staging/pruebas vacío (o un Postgres local con `docker run --rm -p 5433:5432 -e POSTGRES_PASSWORD=postgres postgres:15`).
2. Aplicar las migraciones en orden:
   ```bash
   psql "$STAGING_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/0001_esquema_base.sql
   psql "$STAGING_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/0002_indice_dedup_notification_logs.sql
   psql "$STAGING_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/0003_indices_users_y_app_config.sql
   psql "$STAGING_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/0004_app_config_value_a_text.sql
   ```
3. Restaurar el dump schema-only sobre la base ya migrada y comprobar que no hay errores (`psql ... -f supabase/dumps/produccion_public.sql`); si se restauró el dump completo en una base vacía, ejecutar después las migraciones `0002`–`0004` para comprobar que son idempotentes.
4. Verificar el esquema restaurado con las dos consultas del punto 2 y comparar el resultado con producción.
5. Smoke test funcional contra staging: login en el panel admin, `GET /api/alerts` del Worker apuntando a staging, lectura de `app_config` y `/api/config`, y una baja de prueba con `direct-unsubscribe`.

Anotar la fecha y el resultado de la restauración en este README y en `CHANGELOG.md`; a partir de ahí, `0001` podrá considerarse baseline definitivo.

## Advertencias

- **0001** queda verificado contra producción para las 6 tablas públicas, pero sigue siendo una reconstrucción SQL (no un `pg_dump`). Hasta completar el procedimiento anterior, ante una restauración real contrastar siempre el dump con:
  ```sql
  select table_name, column_name, data_type, is_nullable, column_default
  from information_schema.columns
  where table_schema = 'public'
  order by table_name, ordinal_position;
  ```
  y con `select indexdef from pg_indexes where schemaname = 'public' order by indexname;`.
- Los `revoke`/políticas de 0001 **reproducen lo ya aplicado en producción** el 2026-12-22 (RLS de `app_config`, `push_subscriptions`, `notification_logs` y escrituras de `postal_code_mapping`); no abren nada nuevo.
- `0004` es condicional: si `value` ya es `text` no cambia el tipo. Tras ejecutarlo, el panel admin debe seguir leyendo/guardando la configuración (pestaña Configuración).
- Ningún script borra datos, salvo el paso 2 de **0002**, que elimina filas de log duplicadas conservando la más reciente (no hubo que borrar ninguna en producción).
