-- Run this script in your Supabase SQL Editor

-- 1. Create the Users table
create table public.users (
  id uuid references auth.users not null primary key, -- Links to Supabase Auth
  email text unique not null,
  name text,
  phone text,
  postal_code text,
  language text default 'es',
  is_verified boolean default false,
  preferred_severities text[] default '{ "yellow", "orange", "red" }',
  preferred_event_types text[] default '{}',
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 2. Enable Row Level Security (Security Policies)
alter table public.users enable row level security;

-- 3. Create Policy: Users can see their own data
create policy "Users can view own data" 
  on public.users for select 
  using (auth.uid() = id);

-- 4. Create Policy: Users can update their own data
create policy "Users can update own data" 
  on public.users for update 
  using (auth.uid() = id);

-- 5. Create Policy: New users can insert their own data (during signup)
create policy "Users can insert own data" 
  on public.users for insert 
  with check (auth.uid() = id);

-- 6. (Removed) Admin Policy - "Allow all auth users to read all profiles"
-- This policy allowed ANY authenticated user to read all names/emails and is NOT secure.
-- The real admin panel (/admin) does not depend on it: it uses the Edge Function
-- "admin-api" with the Service Role key (bypasses RLS) behind an HMAC token.
--
-- MIGRATION: if the policy already exists in your database, drop it with:
--   drop policy if exists "Allow all auth users to read all profiles" on public.users;

-- 7. app_config: cerrar el acceso anónimo
-- VERIFICADO el 20-dic-2026: con la anon key (que es pública y viaja en el
-- bundle del frontend) cualquiera podía leer, ACTUALIZAR y BORRAR estas filas,
-- incluida `dashboard_pass` en claro, `dashboard_user` y `admin_audit_log`
-- (es decir: cualquiera podía cambiar la contraseña del panel y entrar).
-- El frontend NO lee esta tabla: la consultan el Worker de Cloudflare y las
-- Edge Functions con la Service Role key, que NO está sujeta a RLS.
-- Con RLS habilitado y SIN políticas, solo el service_role tiene acceso.
--
-- MIGRATION: ejecutar en el SQL Editor de Supabase:
--   alter table public.app_config enable row level security;
--   revoke all on table public.app_config from anon, authenticated;
