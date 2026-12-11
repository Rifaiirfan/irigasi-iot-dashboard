/**
 * Utilitas waktu untuk penjadwalan irigasi.
 *
 * Semua tanggal "hari" memakai kalender Asia/Jakarta (WIB, UTC+7, tanpa DST).
 * Waktu disimpan sebagai UTC di database; konversi dilakukan di sini.
 */

export const WIB_TIME_ZONE = "Asia/Jakarta";
export const WIB_UTC_OFFSET = "+07:00";

/** 1 = Senin ... 7 = Minggu */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

const WEEKDAY_BY_NAME: Record<string, Weekday> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

/** Tanggal WIB dalam format `YYYY-MM-DD`. */
export function getWibDateString(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: WIB_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const pick = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? "";

  return `${pick("year")}-${pick("month")}-${pick("day")}`;
}

/** Jam WIB dalam format `HH:MM` (24 jam). */
export function formatWibTime(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: WIB_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

/** Hari dalam seminggu menurut kalender WIB. */
export function getWibWeekday(date: Date = new Date()): Weekday {
  const name = new Intl.DateTimeFormat("en-US", {
    timeZone: WIB_TIME_ZONE,
    weekday: "short",
  }).format(date);

  return WEEKDAY_BY_NAME[name] ?? 1;
}

/**
 * Apakah `planDate` (YYYY-MM-DD) jatuh pada salah satu hari aktif.
 * `scheduleDays` memakai konvensi 1=Senin ... 7=Minggu.
 */
export function isScheduleDay(
  planDate: string,
  scheduleDays: readonly number[]
): boolean {
  if (scheduleDays.length === 0) return false;
  const noonWib = new Date(`${planDate}T12:00:00${WIB_UTC_OFFSET}`);
  return scheduleDays.includes(getWibWeekday(noonWib));
}

/**
 * Ubah tanggal + jam WIB menjadi `Date` (instant UTC).
 * Contoh: ("2026-12-12", "05:00") -> 2026-12-11T22:00:00.000Z
 */
export function parseWibDateTime(planDate: string, time: string): Date {
  const normalized = time.length === 5 ? `${time}:00` : time;
  const date = new Date(`${planDate}T${normalized}${WIB_UTC_OFFSET}`);

  if (Number.isNaN(date.getTime())) {
    throw new Error(`Waktu WIB tidak valid: ${planDate} ${time}`);
  }

  return date;
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}

/** Ubah jam `HH:MM` (atau `HH:MM:SS`) menjadi menit sejak tengah malam. */
export function timeToMinutes(time: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)/.exec(time);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * Geser jam `HH:MM` sebanyak `minutes`, dibungkus dalam 24 jam.
 * Dipakai untuk menyusun jadwal berurutan antar petak (stagger).
 */
export function addMinutesToTime(time: string, minutes: number): string {
  const base = timeToMinutes(time);
  if (base === null) {
    throw new Error(`Waktu tidak valid: ${time}`);
  }

  const total = (((base + Math.round(minutes)) % 1440) + 1440) % 1440;
  const hour = Math.floor(total / 60);
  const minute = total % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/** Selisih menit antara `later` dan `earlier` (bisa negatif). */
export function minutesBetween(earlier: Date, later: Date): number {
  return (later.getTime() - earlier.getTime()) / 60_000;
}

/**
 * Apakah jadwal sudah lewat toleransi tanpa ada sesi yang berjalan.
 * Dipakai untuk menandai sesi `missed`.
 */
export function isPastMissedTolerance(
  scheduledAt: Date,
  now: Date,
  toleranceMinutes: number
): boolean {
  return now.getTime() > scheduledAt.getTime() + toleranceMinutes * 60_000;
}
