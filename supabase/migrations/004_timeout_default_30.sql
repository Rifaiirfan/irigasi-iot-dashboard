-- ============================================================================
-- 004_timeout_default_30.sql
-- Turunkan default timeout per petak dari 240 menit menjadi 30 menit.
--
-- Catatan: nilai yang sudah tersimpan di baris lama TIDAK diubah otomatis
-- (agar tidak menimpa pengaturan yang sengaja diset pengguna). UI menampilkan
-- 30 menit untuk petak bermode 'berurutan' (data pra-paralel) dan menyimpan
-- nilainya saat pengguna menekan Simpan Jadwal.
-- ============================================================================

alter table public.devices
  alter column timeout_per_plant_minutes set default 30;

alter table public.irrigation_plans
  alter column timeout_per_plant_minutes set default 30;
