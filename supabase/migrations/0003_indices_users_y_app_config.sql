-- ═══════════════════════════════════════════════════════════════════════════
-- 0003 · Índices: alta en users.postal_code, baja de idx_app_config_key
-- ───────────────────────────────────────────────────────────────────────────
-- Pendiente «Índices» de la revisión integral (ROADMAP → Base de datos):
--   · FALTA índice en users.postal_code: el cron del Worker lo consulta en
--     CADA ejecución con .in('postal_code', …) (worker/src/notifications.ts:208)
--     → sin índice es un full scan sobre users en cada pasada de alertas.
--   · SOBRA idx_app_config_key: redundante con el UNIQUE de `key` (que ya
--     crea su propio índice); solo vivía en legacy/create_config_table.sql
--     y el baseline 0001 deja de crearla a propósito.
-- Idempotente.
-- ═══════════════════════════════════════════════════════════════════════════

-- 1) Índice para las consultas del cron (`.in('postal_code', …)`).
create index if not exists idx_users_postal_code
  on public.users (postal_code);

-- 2) Quitar la redundante (el UNIQUE de `key` sigue asegurando la unicidad
--    y su índice b-tree sirve para las búsquedas por clave).
drop index if exists public.idx_app_config_key;

-- 3) Verificación
do $$
declare r record;
begin
  for r in select indexname, indexdef from pg_indexes
           where schemaname = 'public'
             and (indexname like 'idx_users_postal_code%'
                  or (tablename = 'app_config'))
           order by tablename, indexname
  loop
    raise notice 'INDICE → %: %', r.indexname, r.indexdef;
  end loop;
end $$;
