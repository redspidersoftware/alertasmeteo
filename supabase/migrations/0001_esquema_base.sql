-- ═══════════════════════════════════════════════════════════════════════════
-- 0001 · Baseline del esquema real de MeteoAlerta (público)
-- ───────────────────────────────────────────────────────────────────────────
-- Cierra el pendiente «Sin carpeta migrations/ y esquema versionado
-- incompleto» (ROADMAP, revisión integral 2026-12-22 → Base de datos).
--
-- Hasta ahora el DDL vivía repartido en 5 ficheros (supabase_schema.sql +
-- 4 de supabase/legacy/) y 3 tablas EN USO no existían en ninguno:
--   · postal_code_mapping   (la lee la web, la escribe el Worker)
--   · push_subscriptions    (solo el Worker, con Service Role)
--   · weather_alerts        (solo el Worker, con Service Role)
-- y 2 columnas de users (telegram_chat_id, daily_forecast) tampoco estaban
-- versionadas. Este script reconstruye TODO de forma idempotente
-- (if not exists / drop policy if exists): seguro sobre la BD actual y
-- suficiente para restaurar desde cero si se pierde la BD.
--
-- ✅ Ejecutado en producción el 2026-12-28 y contrastado con el esquema real
--   (information_schema.columns + pg_indexes): tipos, defaults y nulabilidad
--   corregidos para reflejar producción (weather_alerts usa timestamptz,
--   event/severity/area_desc son nullable, users.daily_forecast default true).
-- RLS: reproduce lo ya aplicado en producción el 2026-12-22; no abre nada.
-- ═══════════════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto;     -- gen_random_uuid()
create extension if not exists "uuid-ossp";  -- uuid_generate_v4() (app_config, legacy)

-- ── 1. users ────────────────────────────────────────────────────────────────
-- Igual que supabase_schema.sql + las 2 columnas en uso no versionadas.
-- La FK hacia auth.users lleva ON DELETE CASCADE (aplicado en producción el
-- 2026-12-22: antes el borrado por Auth devolvía 23503).
create table if not exists public.users (
  id                    uuid primary key references auth.users (id) on delete cascade,
  email                 text unique not null,
  name                  text,
  phone                 text,
  postal_code           text,
  language              text default 'es',
  is_verified           boolean default false,
  preferred_severities  text[] default '{ "yellow", "orange", "red" }',
  preferred_event_types text[] default '{}',
  telegram_chat_id      text,               -- vínculo con el bot @alertasMeteoBot (Worker)
  daily_forecast        boolean default true,  -- informe diario por email (Worker)
  created_at            timestamptz default timezone('utc'::text, now()) not null
);

alter table public.users enable row level security;

-- Políticas «datos propios» (idempotentes: drop + create normaliza nombres).
drop policy if exists "Users can view own data"  on public.users;
drop policy if exists "Users can update own data" on public.users;
drop policy if exists "Users can insert own data" on public.users;
create policy "Users can view own data"
  on public.users for select using (auth.uid() = id);
create policy "Users can update own data"
  on public.users for update using (auth.uid() = id);
create policy "Users can insert own data"
  on public.users for insert with check (auth.uid() = id);
-- Nota: la política «Allow all auth users to read all profiles» se eliminó de
-- producción el 2026-12-22 (drop policy); no se recrea. El admin usa
-- admin-api con Service Role, que no está sujeta a RLS.

-- ── 2. app_config ───────────────────────────────────────────────────────────
-- De supabase/legacy/create_config_table.sql + el cierre RLS del 2026-12-22.
-- Aquí vive también el registro de auditoría del panel: la CLAVE
-- 'admin_audit_log' (no es una tabla). Con RLS activo y SIN políticas, solo
-- service_role accede (Worker y Edge Functions).
create table if not exists public.app_config (
  id          uuid default uuid_generate_v4() primary key,
  key         varchar(255) not null unique,
  value       jsonb not null,   -- véase 0004 (conversión opcional a text)
  description text,
  created_at  timestamptz default now(),
  updated_at  timestamptz default now()
);

alter table public.app_config enable row level security;
revoke all on public.app_config from anon, authenticated;

create or replace function public.update_updated_at_column()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_app_config_updated_at on public.app_config;
create trigger trg_app_config_updated_at
  before update on public.app_config
  for each row execute function public.update_updated_at_column();

-- ⚠ No se crea idx_app_config_key (redundante con el UNIQUE de `key`):
--   la elimina 0003.

-- ── 3. notification_logs ────────────────────────────────────────────────────
-- De legacy/create_notification_logs.sql + legacy/update_notification_logs.sql
-- (columnas user_id/alert_id + FK CASCADE, confirmada en producción: al borrar
-- una cuenta se arrastra su log).
create table if not exists public.notification_logs (
  id         uuid primary key default gen_random_uuid(),
  type       text not null,              -- 'email' | 'telegram' | 'push'
  recipient  text not null,              -- email o chat_id (en push: el user_id)
  created_at timestamptz default now(),
  user_id    uuid references public.users (id) on delete cascade,
  alert_id   text                        -- clave de deduplicación (notifKey)
);

create index if not exists idx_notification_logs_user_id   on public.notification_logs (user_id);
create index if not exists idx_notification_logs_alert_id  on public.notification_logs (alert_id);
create index if not exists idx_notification_logs_created_at on public.notification_logs (created_at);
-- El índice UNIQUE de deduplicación lo define y unifica 0002 (aquí había dos
-- definiciones incompatibles con el mismo nombre).

alter table public.notification_logs enable row level security;
revoke all on public.notification_logs from anon, authenticated; -- cerrado 2026-12-22

-- ── 4. postal_code_mapping ──────────────────────────────────────────────────
-- Tabla huérfana (sin DDL versionado hasta ahora). Columnas según el upsert
-- del Worker (worker/src/index.ts: onConflict 'postal_code') y la lectura de
-- la web (NuevaPage). La web SOLO lee; la escritura se cerró el 2026-12-22.
create table if not exists public.postal_code_mapping (
  postal_code     text primary key,
  aemet_zone_name text not null,
  province        text
);

alter table public.postal_code_mapping enable row level security;
revoke all on public.postal_code_mapping from anon, authenticated;
grant select on public.postal_code_mapping to anon, authenticated;
drop policy if exists "Lectura pública del mapeo CP" on public.postal_code_mapping;
drop policy if exists "lectura publica de zonas" on public.postal_code_mapping;
create policy "Lectura pública del mapeo CP"
  on public.postal_code_mapping for select using (true);

-- ── 5. push_subscriptions ───────────────────────────────────────────────────
-- Tabla huérfana. Columnas según el upsert del Worker (/api/push-subscribe,
-- onConflict 'endpoint') y las lecturas de notificaciones. Al borrar una
-- cuenta, sus suscripciones se borran en cascada (probado en producción).
create table if not exists public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references public.users (id) on delete cascade,
  endpoint   text not null unique,        -- máx. 512 car. (validado en el Worker)
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz default now()
);

alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated; -- cerrado 2026-12-22

-- ── 6. weather_alerts ───────────────────────────────────────────────────────
-- Tabla huérfana: el history/cron del Worker guarda aquí las alertas del feed
-- CAP de AEMET (upsert con onConflict 'aemet_id'). Columnas según
-- worker/src/types.ts (AlertRow) y los select del panel.
-- Tipos confirmados contra producción el 2026-12-28: sent/effective/expires
-- son timestamptz; event/severity/area_desc admiten null.
create table if not exists public.weather_alerts (
  id          uuid primary key default gen_random_uuid(),
  aemet_id    text not null unique,
  sent        timestamptz,
  status      text,
  msg_type    text,
  event       text,
  severity    text,
  effective   timestamptz,
  expires     timestamptz,
  headline    text,
  description text,
  instruction text,
  area_desc   text,
  raw_json    jsonb,                       -- polígonos AEMET ya extraídos
  created_at  timestamptz default now()
);

create index if not exists idx_weather_alerts_expires    on public.weather_alerts (expires);
create index if not exists idx_weather_alerts_created_at on public.weather_alerts (created_at);

alter table public.weather_alerts enable row level security;
revoke all on public.weather_alerts from anon, authenticated; -- solo Service Role

-- ── 7. Verificación ─────────────────────────────────────────────────────────
-- Debe listar las 6 tablas con sus columnas (comparar con producción):
--   select table_name, column_name, data_type, is_nullable, column_default
--   from information_schema.columns
--   where table_schema = 'public'
--   order by table_name, ordinal_position;
