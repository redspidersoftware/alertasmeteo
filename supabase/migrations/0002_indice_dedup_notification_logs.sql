-- ═══════════════════════════════════════════════════════════════════════════
-- 0002 · Unificar idx_notification_logs_dedup (dos definiciones incompatibles)
-- ───────────────────────────────────────────────────────────────────────────
-- Pendiente de la revisión integral (ROADMAP → Base de datos):
--   · legacy/fix_notification_dedup.sql    → (type, recipient, alert_id)
--     WHERE alert_id IS NOT NULL
--   · legacy/update_notification_logs.sql  → DROP + (user_id, type, alert_id)
--     WHERE user_id IS NOT NULL AND alert_id IS NOT NULL
-- Con IF NOT EXISTS, la que quedara viva dependía del orden de ejecución y
-- no hay constancia de cuál fue. Este script la VERIFICA (NOTICE «ANTES»),
-- limpia duplicados si los hubiera y la UNIFICA.
--
-- Decisión: gana la forma (user_id, type, alert_id) — es la que espera el
-- Worker: comentario en worker/src/notifications.ts:466 (push guarda
-- recipient = userId «so the DB unique constraint (user_id,type,alert_id)
-- deduplicates correctly») y el pre-dedup en JS usa la clave
-- user_id-type-alert_id. Como el insert del resumen de Telegram al admin va
-- SIN user_id (notifications.ts:67), se añade un índice complementario para
-- las filas sin user_id, que sigue protegiendo ese caso.
-- Idempotente: se puede reejecutar (los NOTICE dirán «ya estaba»).
-- ═══════════════════════════════════════════════════════════════════════════

-- 1) Ver qué definición está VIVA ahora mismo (copiar este NOTICE al roadmap:
--    es la verificación pendiente).
do $$
declare def text;
begin
  select indexdef into def
  from pg_indexes
  where schemaname = 'public' and indexname = 'idx_notification_logs_dedup';
  raise notice 'DEDUP ANTES  → %', coalesce(def, '(no existe ninguna)');
end $$;

-- 2) Quitar duplicados (si el índice único viviente no cubría una de las dos
--    formas, pudo colarse alguno). Se conserva la fila MÁS RECIENTE.
do $$
declare removed integer;
begin
  -- a) Duplicados de la forma nueva (user_id, type, alert_id)
  with d as (
    select id from (
      select id, row_number() over (
               partition by user_id, type, alert_id
               order by created_at desc nulls last, id desc) rn
      from notification_logs
      where user_id is not null and alert_id is not null
    ) x where rn > 1
  )
  delete from notification_logs nl using d where nl.id = d.id;
  get diagnostics removed = row_count;
  if removed > 0 then
    raise notice 'DEDUP: % fila(s) duplicada(s) por (user_id,type,alert_id) eliminadas (se conservó la más reciente)', removed;
  end if;

  -- b) Duplicados de la forma antigua entre filas SIN user_id
  with d as (
    select id from (
      select id, row_number() over (
               partition by type, recipient, alert_id
               order by created_at desc nulls last, id desc) rn
      from notification_logs
      where user_id is null and alert_id is not null
    ) x where rn > 1
  )
  delete from notification_logs nl using d where nl.id = d.id;
  get diagnostics removed = row_count;
  if removed > 0 then
    raise notice 'DEDUP: % fila(s) duplicada(s) sin user_id por (type,recipient,alert_id) eliminadas', removed;
  end if;
end $$;

-- 3) Unificar: la canónica pasa a la forma que espera el Worker (mismo nombre
--    para no romper referencias de la documentación).
drop index if exists public.idx_notification_logs_dedup;
create unique index if not exists idx_notification_logs_dedup
  on public.notification_logs (user_id, type, alert_id)
  where user_id is not null and alert_id is not null;

-- 4) Complementario: filas SIN user_id (resumen de Telegram al admin,
--    notifications.ts:67) → solo las protegía la definición antigua.
create unique index if not exists idx_notification_logs_dedup_sin_usuario
  on public.notification_logs (type, recipient, alert_id)
  where alert_id is not null and user_id is null;

-- 5) Verificación final (copiar estos NOTICE al cerrar el ítem del roadmap).
do $$
declare r record;
begin
  for r in select indexname, indexdef from pg_indexes
           where schemaname = 'public'
             and indexname in ('idx_notification_logs_dedup',
                               'idx_notification_logs_dedup_sin_usuario')
           order by indexname
  loop
    raise notice 'DEDUP DESPUÉS → %: %', r.indexname, r.indexdef;
  end loop;
end $$;
