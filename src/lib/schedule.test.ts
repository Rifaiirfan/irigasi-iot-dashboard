import assert from "node:assert/strict";
import { test } from "node:test";
import {
  getNextScheduleLabel,
  normalizeScheduleDays,
  normalizeScheduleTime,
} from "./schedule.ts";

test("normalizeScheduleTime menerima HH:MM dan HH:MM:SS", () => {
  assert.equal(normalizeScheduleTime("05:00"), "05:00");
  assert.equal(normalizeScheduleTime("05:00:00"), "05:00");
  assert.equal(normalizeScheduleTime("23:59:59"), "23:59");
});

test("normalizeScheduleTime memakai default untuk nilai kosong/tidak valid", () => {
  assert.equal(normalizeScheduleTime(null), "05:00");
  assert.equal(normalizeScheduleTime(undefined), "05:00");
  assert.equal(normalizeScheduleTime("25:00"), "05:00");
  assert.equal(normalizeScheduleTime("bukan-jam"), "05:00");
});

test("normalizeScheduleDays mengurutkan, membuang duplikat dan nilai invalid", () => {
  assert.deepEqual(normalizeScheduleDays([5, 1, 3, 3, 0, 8]), [1, 3, 5]);
  assert.deepEqual(normalizeScheduleDays([]), []);
});

// Rabu, 16 Desember 2026, 12:00 WIB (05:00 UTC)
const WEDNESDAY_NOON_WIB = new Date("2026-12-16T05:00:00.000Z");

test("getNextScheduleLabel memilih jadwal hari ini yang belum lewat", () => {
  assert.equal(
    getNextScheduleLabel(
      [{ schedule_time: "13:00:00", schedule_days: [3] }],
      WEDNESDAY_NOON_WIB
    ),
    "Hari ini 13:00"
  );
});

test("getNextScheduleLabel melewati jadwal hari ini yang sudah lewat", () => {
  assert.equal(
    getNextScheduleLabel(
      [{ schedule_time: "11:00", schedule_days: [3] }],
      WEDNESDAY_NOON_WIB
    ),
    "Rabu 11:00"
  );
});

test("getNextScheduleLabel mengenali besok dan hari lain", () => {
  assert.equal(
    getNextScheduleLabel(
      [{ schedule_time: "06:00", schedule_days: [4] }],
      WEDNESDAY_NOON_WIB
    ),
    "Besok 06:00"
  );
  assert.equal(
    getNextScheduleLabel(
      [{ schedule_time: "06:00", schedule_days: [7] }],
      WEDNESDAY_NOON_WIB
    ),
    "Minggu 06:00"
  );
});

test("getNextScheduleLabel memilih waktu terdekat dari beberapa petak", () => {
  assert.equal(
    getNextScheduleLabel(
      [
        { schedule_time: "17:00", schedule_days: [3] },
        { schedule_time: "13:00", schedule_days: [3] },
        { schedule_time: "05:00", schedule_days: [4] },
      ],
      WEDNESDAY_NOON_WIB
    ),
    "Hari ini 13:00"
  );
});

test("getNextScheduleLabel mengembalikan null bila tidak ada slot", () => {
  assert.equal(getNextScheduleLabel([], WEDNESDAY_NOON_WIB), null);
  assert.equal(
    getNextScheduleLabel(
      [{ schedule_time: "05:00", schedule_days: [] }],
      WEDNESDAY_NOON_WIB
    ),
    null
  );
});
