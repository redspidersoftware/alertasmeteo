-- ═══════════════════════════════════════════════════════════════════════════
-- 0004 (OPCIONAL) · app_config.value: de jsonb a text
-- ───────────────────────────────────────────────────────────────────────────
-- Pendiente «app_config.value es JSONB pero se guardan strings» (ROADMAP →
-- Base de datos). El roadmap planteaba dos salidas:
--   a) la columna pasa a text (lo que de facto ya es)   ← ESTE SCRIPT
--   b) escribir/leer siempre JSON de verdad (cambiaría todos los writers)
-- Se prepara la (a) por ser la de menor riesgo: no toca código (los
-- `String(v).replace(/^"|"$/g,'')` del Worker y de las Edge Functions pasan a
-- ser no-ops inofensivos) y arregla de raíz los lectores que hacían
-- JSON.parse sobre valores que PostgREST devolvía ya parseados como array
-- (p. ej. telegram_summary_hours/levels en worker/src/index.ts).
--
-- ⚠ EJECUTAR SOLO SI SE ACEPTA LA OPCIÓN «COLUMN TEXT» (decisión pendiente
--   en el roadmap). Es condicional: si `value` ya es text, no hace nada y lo
--   dice por NOTICE, así que reejecutar no rompe nada.
--
-- Impacto: 16 filas aprox. (todo app_config). No hay rollback necesario:
-- convertir de vuelta sería `alter column value type jsonb using value::jsonb`.
-- ═══════════════════════════════════════════════════════════════════════════

do $$
declare
  t        text;
  affected integer;
begin
  select data_type into t
  from information_schema.columns
  where table_schema = 'public' and table_name = 'app_config'
    and column_name = 'value';

  if t is null then
    raise notice 'app_config.value: no existe la tabla/columna (¿se ejecutó 0001?)';
  elsif t = 'jsonb' then
    -- #>> '{}' extrae el escalar sin las comillas del JSON: cada valor queda
    -- como texto plano, que es como todos los lectores lo tratan hoy.
    -- btrim extra limpia las comillas de los valores doblemente codificados
    -- (p. ej. jsonb '"\"2026-12-27\""' → text '2026-12-27').
    execute 'alter table public.app_config alter column value type text using btrim(value #>> ''{}'', ''"'')';
    get diagnostics affected = row_count;
    raise notice 'app_config.value: convertida de jsonb a text (columna completa, % filas en la tabla)', affected;
  else
    raise notice 'app_config.value: ya es %; nada que hacer', t;
  end if;
end $$;

-- Normalización idempotente de valores doblemente codificados que hubieran
-- quedado con comillas envolventes tras ejecutar el bloque anterior.
update public.app_config
   set value = btrim(value, '"')
 where length(value) >= 2
   and left(value, 1) = '"' and right(value, 1) = '"';

-- Verificación posterior: en el Table Editor los valores deben verse SIN
-- comillas envolventes, y en el panel admin (pestaña Configuración) guardar
-- y releer la config debe seguir funcionando.
