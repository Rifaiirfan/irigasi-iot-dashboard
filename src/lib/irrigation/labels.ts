import type { AlertType, PlanStatus } from "@/lib/types";

export const PLAN_STATUS_LABEL: Record<PlanStatus, string> = {
  active: "AKTIF",
  skipped: "DILEWATI",
  completed: "SELESAI",
  superseded: "DIGANTI",
};

export const SKIP_REASON_LABEL: Record<string, string> = {
  MODE_MANUAL: "Mode manual",
  JADWAL_NONAKTIF: "Jadwal nonaktif",
  DIAKTIFKAN_SETELAH_JADWAL: "Diaktifkan setelah jam jadwal",
  DILEWATI_MANUAL: "Dilewati manual",
  TERLEWAT_OFFLINE: "Terlewat karena perangkat offline",
  MANUAL_HARI_ITU: "Sudah disiram manual hari ini",
};

export const ELIGIBILITY_LABEL: Record<string, string> = {
  ELIGIBLE: "Siap dijalankan",
  MODE_MANUAL: "Mode masih manual",
  JADWAL_NONAKTIF: "Jadwal belum diaktifkan",
  BUKAN_HARI_JADWAL: "Hari ini bukan hari jadwal",
  PLAN_SUDAH_ADA: "Plan hari ini sudah ada",
};

export const ALERT_LABEL: Record<AlertType, string> = {
  offline_at_schedule: "Perangkat offline saat jadwal",
  missed_session: "Sesi otomatis terlewat",
  no_flow: "Tidak ada aliran air",
  flow_while_closed: "Aliran saat valve tertutup",
  over_target: "Kelebihan air",
  under_target: "Kekurangan air",
};
