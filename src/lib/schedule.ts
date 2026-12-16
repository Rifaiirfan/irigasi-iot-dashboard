/**
 * Konstanta & utilitas penjadwalan.
 *
 * Konvensi hari mengikuti database dan `@/lib/format`:
 * 1 = Senin ... 7 = Minggu.
 *
 * Modul ini sengaja tidak mengimpor modul lain agar bisa dipakai langsung
 * oleh komponen client, API route, dan unit test Node tanpa transpiler.
 */

export const DEFAULT_SCHEDULE_TIME = "05:00";
export const DEFAULT_STAGGER_DELAY = 2;
export const DEFAULT_TIMEOUT_MINUTES = 30;
export const DEFAULT_MAX_COMPENSATION = 20;
export const DEFAULT_DAILY_LIMIT_FACTOR = 2;

export interface ScheduleDayOption {
  value: number;
  short: string;
  label: string;
}

export const SCHEDULE_DAY_OPTIONS: ScheduleDayOption[] = [
  { value: 1, short: "Sen", label: "Senin" },
  { value: 2, short: "Sel", label: "Selasa" },
  { value: 3, short: "Rab", label: "Rabu" },
  { value: 4, short: "Kam", label: "Kamis" },
  { value: 5, short: "Jum", label: "Jumat" },
  { value: 6, short: "Sab", label: "Sabtu" },
  { value: 7, short: "Min", label: "Minggu" },
];

export const ALL_SCHEDULE_DAYS = SCHEDULE_DAY_OPTIONS.map((d) => d.value);

export function isValidScheduleTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/** Ubah `HH:MM:SS` (kolom time Postgres) menjadi `HH:MM`. */
export function normalizeScheduleTime(value: string | null | undefined): string {
  if (!value) return DEFAULT_SCHEDULE_TIME;
  const match = /^([01]\d|2[0-3]):([0-5]\d)/.exec(value);
  return match ? `${match[1]}:${match[2]}` : DEFAULT_SCHEDULE_TIME;
}

export function normalizeScheduleDays(days: readonly number[]): number[] {
  const valid = days.filter((day) => day >= 1 && day <= 7);
  return [...new Set(valid)].sort((a, b) => a - b);
}

const DAY_LABELS = [
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
  "Minggu",
] as const;

export interface ScheduleSlot {
  schedule_time: string;
  schedule_days: readonly number[];
}

const WIB_TIME_ZONE = "Asia/Jakarta";

const WEEKDAY_BY_NAME: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

function getWibWeekday(date: Date): number {
  const name = new Intl.DateTimeFormat("en-US", {
    timeZone: WIB_TIME_ZONE,
    weekday: "short",
  }).format(date);
  return WEEKDAY_BY_NAME[name] ?? 1;
}

function timeToMinutes(value: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)/.exec(value);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * Label jadwal berikutnya dari sekumpulan slot (jam + hari), dihitung
 * memakai kalender WIB. Contoh keluaran: "Hari ini 05:00", "Besok 05:00",
 * "Senin 05:00".
 */
export function getNextScheduleLabel(
  slots: readonly ScheduleSlot[],
  now: Date = new Date()
): string | null {
  if (slots.length === 0) return null;

  const nowClock = new Intl.DateTimeFormat("en-GB", {
    timeZone: WIB_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(now);
  const nowMinutes = timeToMinutes(nowClock);
  if (nowMinutes === null) return null;

  const nowWeekday = getWibWeekday(now);

  let bestOffset = Number.POSITIVE_INFINITY;
  let bestMinutes = Number.POSITIVE_INFINITY;
  let bestTime = "";
  let bestDay: number = nowWeekday;

  // Cari kemunculan terdekat dalam 8 hari (offset 7 = hari yang sama,
  // pekan depan, untuk jadwal hari ini yang sudah lewat).
  for (let offset = 0; offset <= 7; offset += 1) {
    const day = ((nowWeekday - 1 + offset) % 7) + 1;

    for (const slot of slots) {
      if (!slot.schedule_days.includes(day)) continue;

      const minutes = timeToMinutes(slot.schedule_time);
      if (minutes === null) continue;
      if (offset === 0 && minutes <= nowMinutes) continue;

      const isEarlier =
        offset < bestOffset ||
        (offset === bestOffset && minutes < bestMinutes);
      if (!isEarlier) continue;

      bestOffset = offset;
      bestMinutes = minutes;
      bestTime = normalizeScheduleTime(slot.schedule_time);
      bestDay = day;
    }
  }

  if (!Number.isFinite(bestOffset)) return null;

  const prefix =
    bestOffset === 0
      ? "Hari ini"
      : bestOffset === 1
        ? "Besok"
        : DAY_LABELS[bestDay - 1];

  return `${prefix} ${bestTime}`;
}
