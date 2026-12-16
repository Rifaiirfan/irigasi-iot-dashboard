/**
 * Format waktu relatif dengan tooltip waktu absolut
 */

export function formatRelativeTime(
  date: string | null | undefined,
  now: Date = new Date()
): { relative: string; absolute: string } {
  if (!date) {
    return { relative: "-", absolute: "-" };
  }

  const target = new Date(date).getTime();
  const diffMs = now.getTime() - target;
  const abs = new Date(date).toLocaleTimeString("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
  });

  if (diffMs < 0) {
    return { relative: "Baru saja", absolute: abs };
  }

  const diffMins = Math.floor(diffMs / 60_000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffMins < 1) {
    return { relative: "Baru saja", absolute: abs };
  }
  if (diffMins < 60) {
    return { relative: `${diffMins} menit lalu`, absolute: abs };
  }
  if (diffHours < 24) {
    return { relative: `${diffHours} jam lalu`, absolute: abs };
  }
  return { relative: `${diffDays} hari lalu`, absolute: abs };
}

/**
 * Format duration sejak sesi dimulai
 */
export function formatSessionDuration(startedAt: string | null): string {
  if (!startedAt) return "-";
  
  const start = new Date(startedAt).getTime();
  const now = Date.now();
  const diffMs = now - start;

  const mins = Math.floor(diffMs / 60_000);
  const hours = Math.floor(mins / 60);
  const days = Math.floor(hours / 24);

  if (hours < 1) return `${mins} menit`;
  if (days < 1) return `${hours} jam ${mins % 60} menit`;
  return `${days} hari ${hours % 24} jam`;
}