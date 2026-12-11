import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  addMinutes,
  addMinutesToTime,
  formatWibTime,
  getWibDateString,
  getWibWeekday,
  isPastMissedTolerance,
  isScheduleDay,
  minutesBetween,
  parseWibDateTime,
  timeToMinutes,
} from "./time.ts";

describe("getWibDateString", () => {
  it("memakai tanggal WIB, bukan UTC", () => {
    // 2026-12-11 17:30 UTC = 2026-12-12 00:30 WIB
    assert.equal(
      getWibDateString(new Date("2026-12-11T17:30:00Z")),
      "2026-12-12"
    );
  });

  it("tetap tanggal yang sama sebelum tengah malam WIB", () => {
    // 2026-12-11 16:59 UTC = 2026-12-11 23:59 WIB
    assert.equal(
      getWibDateString(new Date("2026-12-11T16:59:00Z")),
      "2026-12-11"
    );
  });
});

describe("hari jadwal WIB", () => {
  it("mengenali Senin = 1", () => {
    assert.equal(getWibWeekday(new Date("2026-12-14T05:00:00+07:00")), 1);
  });

  it("hanya cocok pada hari yang dipilih", () => {
    assert.equal(isScheduleDay("2026-12-14", [1, 3, 5]), true);
    assert.equal(isScheduleDay("2026-12-15", [1, 3, 5]), false);
    assert.equal(isScheduleDay("2026-12-14", []), false);
  });
});

describe("parseWibDateTime", () => {
  it("mengubah 05:00 WIB menjadi 22:00 UTC hari sebelumnya", () => {
    assert.equal(
      parseWibDateTime("2026-12-12", "05:00").toISOString(),
      "2026-12-11T22:00:00.000Z"
    );
  });

  it("menerima format jam dari kolom time (HH:MM:SS)", () => {
    assert.equal(
      parseWibDateTime("2026-12-12", "05:00:00").toISOString(),
      "2026-12-11T22:00:00.000Z"
    );
  });
});

describe("formatWibTime", () => {
  it("menampilkan jam WIB 24 jam", () => {
    assert.equal(formatWibTime(new Date("2026-12-11T22:00:00Z")), "05:00");
    assert.equal(formatWibTime(new Date("2026-12-11T17:05:00Z")), "00:05");
  });
});

describe("aritmetika waktu", () => {
  it("menambah menit", () => {
    const base = new Date("2026-12-11T22:00:00Z");
    assert.equal(addMinutes(base, 30).toISOString(), "2026-12-11T22:30:00.000Z");
  });

  it("menghitung selisih menit", () => {
    const start = new Date("2026-12-11T22:00:00Z");
    const end = new Date("2026-12-11T22:45:00Z");
    assert.equal(minutesBetween(start, end), 45);
  });

  it("menandai lewat toleransi hanya setelah batas", () => {
    const scheduled = new Date("2026-12-11T22:00:00Z");
    assert.equal(
      isPastMissedTolerance(scheduled, new Date("2026-12-11T22:30:00Z"), 30),
      false
    );
    assert.equal(
      isPastMissedTolerance(scheduled, new Date("2026-12-11T22:31:00Z"), 30),
      true
    );
  });
});

describe("jam jadwal (stagger)", () => {
  it("mengubah jam menjadi menit sejak tengah malam", () => {
    assert.equal(timeToMinutes("05:00"), 300);
    assert.equal(timeToMinutes("05:15:00"), 315);
    assert.equal(timeToMinutes("24:00"), null);
  });

  it("menggeser jam dan membungkus dalam 24 jam", () => {
    assert.equal(addMinutesToTime("05:00", 15), "05:15");
    assert.equal(addMinutesToTime("23:50", 20), "00:10");
    assert.equal(addMinutesToTime("00:00", -15), "23:45");
  });

  it("menyusun jadwal petak berurutan", () => {
    const anchor = "05:00";
    const times = [0, 1, 2].map((i) => addMinutesToTime(anchor, i * 15));
    assert.deepEqual(times, ["05:00", "05:15", "05:30"]);
  });
});
