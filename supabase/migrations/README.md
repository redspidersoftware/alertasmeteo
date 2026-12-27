# Migraciones SQL — MeteoAlerta

> SQL de cierre de los 4 pendientes de **base de datos** de la [revisión integral del 2026-12-22](../../ROADMAP.md) («Mejoras propuestas — pendientes → Base de datos»), preparado el 2026-12-27.
>
> Este proyecto no usa la CLI de migraciones de Supabase (`supabase/` solo contiene `functions/`): los scripts se ejecutan **a mano, en orden, en el SQL Editor** de Supabase (Dashboard → SQL Editor → New query → pegar → Run). El prefijo numérico marca el orden.

## Orden de ejecución

| # | Fichero | Qué hace | ¿Opcional? |
|---|---------|----------|------------|
| 1 | `0001_esquema_base.sql` | **Baseline del esquema real**: crea con `if not exists` lo que falta (tablas huérfanas `postal_code_mapping`, `push_subscriptions`, `weather_alerts` y las columnas `users.telegram_chat_id`/`daily_forecast`), normaliza políticas RLS y cierra con `revoke` lo ya cerrado en producción. En la BD actual la mayoría de sentencias son no-ops de verificación; su valor real es la **restauración** si se perdiera la BD. | No |
| 2 | `0002_indice_dedup_notification_logs.sql` | Verifica (con `NOTICE`) qué definición de `idx_notification_logs_dedup` está viva, limpia duplicados si los hubiera y **unifica** el índice con la forma que espera el Worker `(user_id, type, alert_id)`, más un índice complementario para las filas sin `user_id` (resumen de Telegram al admin). | No |
| 3 | `0003_indices_users_y_app_config.sql` | Añade el índice que falta en `users.postal_code` (el cron lo consulta en cada ejecución) y elimina `idx_app_config_key` (redundante con el `UNIQUE` de `key`). | No |
| 4 | `0004_app_config_value_a_text.sql` | Convierte `app_config.value` de `jsonb` a `text` (normaliza el doble codificado). **Ejecutar solo si se acepta la opción «columna text»** del roadmap (es condicional: si la columna ya es `text`, no hace nada). | **Sí** |

## Cómo verificar cada uno

1. **0001** — tras ejecutarlo, `SELECT ... FROM information_schema.columns` (incluido al final del script) debe listar las 6 tablas con sus columnas; y con la **clave anónima** del frontend: `push_subscriptions`, `notification_logs` y `weather_alerts` → **401 (42501)**; `postal_code_mapping` → **200**; escrituras en `postal_code_mapping` → **401**.
2. **0002** — los `NOTICE` del principio (definición ANTES) y del final (las 2 definiciones DESPUÉS). Copia el «ANTES» antes de nada: es la respuesta pendiente del roadmap («cuál está viva»).
3. **0003** — `\d users` o el Table Editor: índice `idx_users_postal_code` presente; `idx_app_config_key` ausente.
4. **0004** — `NOTICE` del script + comprobar en el Table Editor que los valores se ven **sin comillas** y que el panel admin sigue leyendo/guardando config (pestaña Configuración).

## Advertencias

- **0001 es una reconstrucción «best-effort»** a partir del uso que hace el código de cada tabla (Worker, Edge Functions y web): nombres/tipos deducidos, no un `pg_dump`. Antes de fiarte de ella como copia de restauración, compárala con el esquema real:
  ```sql
  select table_name, column_name, data_type, is_nullable, column_default
  from information_schema.columns
  where table_schema = 'public'
  order by table_name, ordinal_position;
  ```
  y con `select indexdef from pg_indexes where schemaname = 'public' order by indexname;`. Ajusta el baseline con las diferencias.
- Los `revoke`/políticas de 0001 **reproducen lo ya aplicado en producción** el 2026-12-22 (RLS de `app_config`, `push_subscriptions`, `notification_logs` y escrituras de `postal_code_mapping`); no abren nada nuevo.
- Ningún script borra datos, salvo el paso 2 de **0002**, que elimina filas de log duplicadas conservando la más reciente (y avisa por `NOTICE` de cuántas).
