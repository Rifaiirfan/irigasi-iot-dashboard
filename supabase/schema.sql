-- Skema Database Supabase untuk Sistem Pemerataan Air Irigasi IoT
-- Jalankan SQL ini di Supabase Dashboard -> SQL Editor

create extension if not exists "pgcrypto";

-- 1. Tabel perangkat / petak lahan
create table if not exists public.devices (
  id text primary key,
  name text not null,
  owner_name text,
  is_valve_open boolean not null default false,
  last_flow_lpm double precision not null default 0,
  last_session_liter double precision not null default 0,
  last_target_liter double precision not null default 2,
  last_seen_at timestamptz,
  created_at timestamptz not null default now()
);

-- 2. Tabel sesi penyiraman
create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  device_id text not null references public.devices(id) on delete cascade,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  target_liter double precision not null check (target_liter > 0),
  actual_liter double precision not null default 0 check (actual_liter >= 0),
  stop_reason text,
  status text not null default 'active' check (status in ('active', 'completed'))
);

create index if not exists idx_sessions_device_started
  on public.sessions (device_id, started_at desc);

-- 3. Tabel pembacaan telemetri periodik
create table if not exists public.readings (
  id bigint generated always as identity primary key,
  device_id text not null references public.devices(id) on delete cascade,
  session_id uuid references public.sessions(id) on delete set null,
  flow_lpm double precision not null default 0 check (flow_lpm >= 0),
  session_liter double precision not null default 0 check (session_liter >= 0),
  valve_open boolean not null default false,
  recorded_at timestamptz not null default now()
);

create index if not exists idx_readings_device_recorded
  on public.readings (device_id, recorded_at desc);

-- 4. Tabel antrean perintah ke ESP32
create table if not exists public.commands (
  id uuid primary key default gen_random_uuid(),
  device_id text not null references public.devices(id) on delete cascade,
  action text not null check (action in ('open', 'stop')),
  target_liter double precision check (target_liter is null or target_liter > 0),
  status text not null default 'pending' check (status in ('pending', 'sent', 'completed', 'cancelled')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create index if not exists idx_commands_device_pending
  on public.commands (device_id, status, created_at asc);

-- ============================================================================
-- Row Level Security (RLS)
-- ============================================================================
alter table public.devices enable row level security;
alter table public.sessions enable row level security;
alter table public.readings enable row level security;
alter table public.commands enable row level security;

-- Pengguna dashboard yang sudah login boleh membaca semua tabel
create policy "Authenticated users can read devices"
  on public.devices for select
  to authenticated
  using (true);

create policy "Authenticated users can read sessions"
  on public.sessions for select
  to authenticated
  using (true);

create policy "Authenticated users can read readings"
  on public.readings for select
  to authenticated
  using (true);

create policy "Authenticated users can read commands"
  on public.commands for select
  to authenticated
  using (true);

-- Data awal prototipe (1 petak)
insert into public.devices (id, name, last_target_liter)
values ('petak-1', 'Petak 1', 2.0)
on conflict (id) do nothing;
