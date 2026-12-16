-- ============================================================================
-- 005_remove_schedule_data.sql
-- Bersihkan data jadwal otomatis setelah UI penjadwal dihentikan.
--
-- PENTING: Jalankan ini HANYA setelah pastikan:
-- 1. Tidak ada sesi otomatis yang sedang berjalan (status='active' WITH source='auto')
-- 2. Semua pemakai sudah memberi tahu bahwa fitur jadwal otomatis tidak lagi diperlukan
-- 3. Backup database sudah dilakukan
--
-- Prasyarat: 002_auto_schedule.sql dan 003_parallel_mode.sql sudah dijalankan.
--
-- Perubahan:
-- - Izinkan status 'cancelled' pada irrigation_plans (sebelumnya ditolak CHECK)
-- - Batalkan plan aktif - beri status 'cancelled' agar audit trail tetap ada
-- - Hapus semua decision_logs
-- - Reset semua device ke mode manual + kosongkan field penjadwal
-- - Hapus plan yang belum selesai (superseded, skipped)
--
-- Idempoten: aman dijalankan ulang.
-- ============================================================================

begin;

-- 0) Longgarkan CHECK constraint status agar menerima 'cancelled'.
--    Constraint aslinya dibuat inline (nama otomatis irrigation_plans_status_check),
--    jadi dicari lewat katalog agar tidak gagal bila namanya berbeda.
do $$
declare
  con_name text;
begin
  for con_name in
    select c.conname
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'irrigation_plans'
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) like '%status%'
  loop
    execute format(
      'alter table public.irrigation_plans drop constraint %I', con_name
    );
  end loop;
end $$;

alter table public.irrigation_plans
  add constraint irrigation_plans_status_check
  check (status in ('active', 'superseded', 'skipped', 'completed', 'cancelled'));

-- 1) Batalkan plan aktif - beri status 'cancelled' agar audit trail tetap ada
update public.irrigation_plans
set status = 'cancelled',
    skip_reason = 'SCHEDULE_REMOVED'
where status = 'active';

-- 2) Hapus decision_logs
delete from public.decision_logs;

-- 3) Reset semua device ke mode manual.
--    GREATEST menjaga agar base_target_liter tetap > 0 (ada CHECK base_target_liter > 0).
update public.devices
set
  control_mode = 'manual',
  schedule_enabled = false,
  base_target_liter = case when last_target_liter > 0 then last_target_liter else 2 end,
  daily_limit_liter = null,
  compensation_enabled = false,
  execution_mode = 'berurutan';

-- 4) Hapus semua plan yang belum selesai (superseded, skipped)
delete from public.irrigation_plans
where status in ('superseded', 'skipped');

commit;

-- 5) Verifikasi (jalankan terpisah setelah commit)
-- select count(*) as remaining_active_plans
--   from public.irrigation_plans where status = 'active';
-- select count(*) as remaining_plans from public.irrigation_plans;
-- select count(*) as remaining_decision_logs from public.decision_logs;
-- select id, control_mode, schedule_enabled, base_target_liter, execution_mode
--   from public.devices order by id;
