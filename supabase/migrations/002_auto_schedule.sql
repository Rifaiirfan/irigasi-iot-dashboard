-- ============================================================================
-- 002_auto_schedule.sql
-- Penyiraman otomatis terjadwal + pemerataan berbasis volume (per petak)
--
-- Default yang dipakai (bisa diubah dari dashboard nanti):
--   - 1 sesi otomatis per petak per hari
--   - jam 05:00 WIB, semua hari
--   - base = base_target_liter (fallback last_target_liter)
--   - batas harian = 2 x base
--   - kompensasi maksimal 20% dari base
--   - toleransi sesi terlewat 30 menit
--   - alert deviasi 10%
--
-- CATATAN: file ini BELUM dijalankan. Review dulu, lalu apply lewat Supabase
-- (SQL Editor atau `apply_migration`). Semua statement idempoten.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1) Pengaturan otomatis per petak
-- ----------------------------------------------------------------------------
alter table public.devices
  add column if not exists control_mode text not null default 'manual'
    check (control_mode in ('manual', 'auto')),
  add column if not exists schedule_enabled boolean not null default false,
  add column if not exists schedule_time time not null default '05:00',
  add column if not exists schedule_days smallint[] not null
    default '{1,2,3,4,5,6,7}'::smallint[],
  add column if not exists stagger_minutes integer not null default 15
    check (stagger_minutes >= 0),
  add column if not exists timezone text not null default 'Asia/Jakarta',
  add column if not exists base_target_liter double precision not null default 2
    check (base_target_liter > 0),
  add column if not exists dosage_liter_per_m2 double precision
    check (dosage_liter_per_m2 is null or dosage_liter_per_m2 > 0),
  add column if not exists area_m2 double precision
    check (area_m2 is null or area_m2 > 0),
  add column if not exists plants_count integer
    check (plants_count is null or plants_count > 0),
  add column if not exists liter_per_plant double precision
    check (liter_per_plant is null or liter_per_plant > 0),
  add column if not exists daily_limit_liter double precision
    check (daily_limit_liter is null or daily_limit_liter > 0),
  add column if not exists compensation_enabled boolean not null default true,
  add column if not exists max_compensation_pct double precision not null default 20
    check (max_compensation_pct >= 0 and max_compensation_pct <= 100),
  add column if not exists missed_tolerance_minutes integer not null default 30
    check (missed_tolerance_minutes >= 0),
  add column if not exists deviation_alert_pct double precision not null default 10
    check (deviation_alert_pct >= 0);

-- Backfill: petak lama memakai last_target_liter sebagai base awal
update public.devices
set base_target_liter = last_target_liter
where base_target_liter is distinct from last_target_liter
  and last_target_liter > 0;

-- ----------------------------------------------------------------------------
-- 2) Plan harian (1 baris per petak per tanggal WIB)
--    session_id dibuat server agar ingest ESP32 idempoten.
-- ----------------------------------------------------------------------------
create table if not exists public.irrigation_plans (
  id uuid primary key default gen_random_uuid(),
  device_id text not null references public.devices(id) on delete cascade,
  plan_date date not null,
  version integer not null default 1 check (version > 0),
  status text not null default 'active'
    check (status in ('active', 'superseded', 'skipped', 'completed')),
  session_id uuid not null default gen_random_uuid(),
  scheduled_at timestamptz not null,
  base_liter double precision not null check (base_liter > 0),
  deficit_liter double precision not null default 0,
  compensation_liter double precision not null default 0,
  target_liter double precision not null check (target_liter > 0),
  daily_limit_liter double precision not null check (daily_limit_liter > 0),
  skip_reason text,
  generated_at timestamptz not null default now(),
  superseded_at timestamptz,
  unique (session_id)
);

-- Hanya boleh ada satu plan aktif per petak per tanggal.
create unique index if not exists uq_irrigation_plans_active_day
  on public.irrigation_plans (device_id, plan_date)
  where status = 'active';

create index if not exists idx_irrigation_plans_device_date
  on public.irrigation_plans (device_id, plan_date desc);

-- ----------------------------------------------------------------------------
-- 3) Metadata tambahan pada sesi
-- ----------------------------------------------------------------------------
alter table public.sessions
  add column if not exists plan_id uuid
    references public.irrigation_plans(id) on delete set null,
  add column if not exists wib_date date,
  add column if not exists source text not null default 'manual'
    check (source in ('manual', 'auto', 'auto_offline')),
  add column if not exists base_liter double precision,
  add column if not exists deficit_liter double precision,
  add column if not exists compensation_liter double precision,
  add column if not exists deviation_pct double precision;

create index if not exists idx_sessions_device_wib_date
  on public.sessions (device_id, wib_date desc);

create index if not exists idx_sessions_plan
  on public.sessions (plan_id);

-- ----------------------------------------------------------------------------
-- 4) Jejak keputusan target (audit: kenapa target hari ini segini)
-- ----------------------------------------------------------------------------
create table if not exists public.decision_logs (
  id bigint generated always as identity primary key,
  device_id text not null references public.devices(id) on delete cascade,
  plan_id uuid references public.irrigation_plans(id) on delete set null,
  session_id uuid references public.sessions(id) on delete set null,
  wib_date date not null,
  base_liter double precision not null,
  deficit_liter double precision not null,
  compensation_liter double precision not null,
  target_liter double precision not null,
  daily_limit_liter double precision not null,
  capped boolean not null default false,
  inputs jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_decision_logs_device_date
  on public.decision_logs (device_id, wib_date desc);

-- ----------------------------------------------------------------------------
-- 5) Alert
-- ----------------------------------------------------------------------------
create table if not exists public.alerts (
  id uuid primary key default gen_random_uuid(),
  device_id text not null references public.devices(id) on delete cascade,
  plan_id uuid references public.irrigation_plans(id) on delete set null,
  session_id uuid references public.sessions(id) on delete set null,
  wib_date date,
  type text not null check (type in (
    'offline_at_schedule',
    'missed_session',
    'no_flow',
    'flow_while_closed',
    'over_target',
    'under_target'
  )),
  severity text not null default 'warning'
    check (severity in ('info', 'warning', 'critical')),
  message text not null,
  dedupe_key text not null,
  acknowledged boolean not null default false,
  created_at timestamptz not null default now(),
  unique (dedupe_key)
);

create index if not exists idx_alerts_device_open
  on public.alerts (device_id, acknowledged, created_at desc);

-- ----------------------------------------------------------------------------
-- 6) RLS: user login hanya baca; penulisan lewat service role / admin client
-- ----------------------------------------------------------------------------
alter table public.irrigation_plans enable row level security;
alter table public.decision_logs enable row level security;
alter table public.alerts enable row level security;

drop policy if exists "Authenticated can read irrigation plans"
  on public.irrigation_plans;
create policy "Authenticated can read irrigation plans"
  on public.irrigation_plans for select to authenticated using (true);

drop policy if exists "Authenticated can read decision logs"
  on public.decision_logs;
create policy "Authenticated can read decision logs"
  on public.decision_logs for select to authenticated using (true);

drop policy if exists "Authenticated can read alerts"
  on public.alerts;
create policy "Authenticated can read alerts"
  on public.alerts for select to authenticated using (true);
