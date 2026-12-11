export function formatTime(iso: string | null): string {
  if (!iso) return "-";
  return new Date(iso).toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function calcDiffPercent(actual: number, target: number): string {
  if (target <= 0) return "0.0%";
  const diff = ((actual - target) / target) * 100;
  const sign = diff > 0 ? "+" : "";
  return `${sign}${diff.toFixed(1)}%`;
}

export function formatEta(minutes: number | null): string {
  if (minutes === null || !Number.isFinite(minutes)) return "-";
  if (minutes < 1) return "< 1 mnt";
  if (minutes < 60) return `±${Math.ceil(minutes)} mnt`;
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  return rest > 0 ? `±${hours} j ${rest} mnt` : `±${hours} j`;
}

/** Jam WIB dalam format `HH:MM` dari timestamp ISO. */
export function formatWibClock(iso: string | null): string {
  if (!iso) return "-";
  return new Date(iso).toLocaleTimeString("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

/** Tanggal + jam WIB dari timestamp ISO. */
export function formatWibDateTime(iso: string | null): string {
  if (!iso) return "-";
  return new Date(iso).toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

const DAY_SHORT = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

/** Daftar hari (1=Senin ... 7=Minggu) menjadi teks singkat. */
export function formatScheduleDays(days: readonly number[]): string {
  if (days.length === 0) return "-";
  if (days.length === 7) return "Setiap hari";
  return days
    .filter((day) => day >= 1 && day <= 7)
    .sort((a, b) => a - b)
    .map((day) => DAY_SHORT[day - 1])
    .join(", ");
}
