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
