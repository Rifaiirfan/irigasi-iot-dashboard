-- ============================================================================
-- 003_parallel_mode.sql
-- Mode eksekusi paralel untuk penyiraman otomatis
--
-- Kolom baru di devices:
--   - execution_mode: 'berurutan' atau 'paralel' (default: 'berurutan')
--   - staggered_open_delay_seconds: jeda buka solenoid antar petak (detik, default 2)
--   - max_solenoid_open: batas solenoid terbuka bersamaan (opsional)
--   - timeout_per_plant_minutes: timeout tiap petak (menit, default 240)
--
-- Idempoten: aman dijalankan ulang.
-- ============================================================================

alter table public.devices
  add column if not exists execution_mode text not null default 'berurutan'
    check (execution_mode in ('berurutan', 'paralel')),
  add column if not exists staggered_open_delay_seconds integer not null default 2
    check (staggered_open_delay_seconds >= 0),
  add column if not exists max_solenoid_open integer
    check (max_solenoid_open is null or max_solenoid_open >= 1),
  add column if not exists timeout_per_plant_minutes integer not null default 240
    check (timeout_per_plant_minutes >= 1);

-- ----------------------------------------------------------------------------
-- Rekam konfigurasi eksekusi pada plan (untuk pratinjau/audit)
-- ----------------------------------------------------------------------------
alter table public.irrigation_plans
  add column if not exists execution_mode text
    check (execution_mode is null or execution_mode in ('berurutan', 'paralel')),
  add column if not exists staggered_open_delay_seconds integer
    check (staggered_open_delay_seconds is null or staggered_open_delay_seconds >= 0),
  add column if not exists max_solenoid_open integer
    check (max_solenoid_open is null or max_solenoid_open >= 1),
  add column if not exists timeout_per_plant_minutes integer
    check (timeout_per_plant_minutes is null or timeout_per_plant_minutes >= 1);

-- ----------------------------------------------------------------------------
-- Log per-petak dalam sesi (mode paralel)
-- Selaras dengan interface PlantSessionLog di src/lib/types.ts
-- ----------------------------------------------------------------------------
create table if not exists public.plant_session_logs (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.sessions(id) on delete cascade,
  device_id text not null references public.devices(id) on delete cascade,
  plant_id text not null,
  wib_date date,
  started_at timestamptz not null default now(),
  closed_at timestamptz,
  target_liter double precision not null default 0
    check (target_liter >= 0),
  actual_liter double precision not null default 0
    check (actual_liter >= 0),
  status text not null default 'pending'
    check (status in ('pending', 'target_achieved', 'timeout', 'macet', 'manual_done')),
  stop_reason text,
  created_at timestamptz not null default now(),
  unique (session_id, plant_id)
);

create index if not exists idx_plant_session_logs_device_date
  on public.plant_session_logs (device_id, wib_date desc);

create index if not exists idx_plant_session_logs_session
  on public.plant_session_logs (session_id);

-- ----------------------------------------------------------------------------
-- RLS: user login hanya baca; penulisan lewat service role / admin client
-- ----------------------------------------------------------------------------
alter table public.plant_session_logs enable row level security;

drop policy if exists "Authenticated can read plant session logs"
  on public.plant_session_logs;
create policy "Authenticated can read plant session logs"
  on public.plant_session_logs for select to authenticated using (true);
