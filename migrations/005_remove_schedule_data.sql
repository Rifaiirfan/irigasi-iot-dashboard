-- ============================================================================
-- 005_remove_schedule_data.sql
-- Bersihkan data jadwal otomatis setelah UI penjadwal dihentikan.
-- 
-- PENTING: Jalankan ini HANYA setelah pastikan:
-- 1. Tidak ada sesi otomatis yang sedang berjalan (status='active' WITH source='auto')
-- 2. Semua pemakai sudah memberi tahu bahwa fitur jadwal otomatis tidak lagi diperlukan
-- 3. Backup database sudah dilakukan
--
-- Perubahan:
-- - Hapus semua plan aktif (status='active') - sesi otomatis yang belum selesai
-- - Hapus semua decision_logs
-- - Reset schedule_enabled ke false untuk semua device
-- - Reset control_mode ke 'manual' untuk semua device
-- - Reset fields penjadwal di device
-- ============================================================================

-- 1. Batalkan plan aktif - beri status 'cancelled' agar audit trail tetap ada
UPDATE irrigation_plans 
SET status = 'cancelled', 
    skip_reason = 'SCHEDULE_REMOVED' 
WHERE status = 'active';

-- 2. Hapus decision_logs
DELETE FROM decision_logs;

-- 3. Reset semua device ke mode manual
UPDATE devices 
SET 
  control_mode = 'manual',
  schedule_enabled = false,
  base_target_liter = last_target_liter,
  daily_limit_liter = NULL,
  compensation_enabled = false,
  execution_mode = 'berurutan';

-- 4. Hapus semua plan yang belum selesai (superseded, skipped)
DELETE FROM irrigation_plans 
WHERE status IN ('superseded', 'skipped');

-- 5. Verifikasi: beri tahu admin
-- SELECT COUNT(*) as remaining_active_sessions FROM sessions WHERE status = 'active';
-- SELECT COUNT(*) as remaining_plans FROM irrigation_plans;
-- SELECT COUNT(*) as remaining_decision_logs FROM decision_logs;