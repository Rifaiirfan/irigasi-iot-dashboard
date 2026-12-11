import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  computeBaseLiter,
  computeDailyTarget,
  computeDeficitLiter,
  computeDeviationPct,
  computeTarget,
  evaluateDeviationAlert,
  evaluatePlanEligibility,
  round1,
} from "./target.ts";
import {
  getWibDateString,
  getWibWeekday,
  isPastMissedTolerance,
  isScheduleDay,
  minutesBetween,
  parseWibDateTime,
} from "./time.ts";

describe("round1", () => {
  it("membulatkan ke satu desimal", () => {
    assert.equal(round1(2.04), 2);
    assert.equal(round1(2.05), 2.1);
    assert.equal(round1(2.449), 2.4);
    assert.equal(round1(2.45), 2.5);
  });
});

describe("computeBaseLiter", () => {
  it("memprioritaskan dosis x luas", () => {
    assert.equal(
      computeBaseLiter({
        dosageLiterPerM2: 2,
        areaM2: 10,
        literPerPlant: 0.5,
        plantsCount: 4,
        baseTargetLiter: 5,
      }),
      20
    );
  });

  it("memakai liter/tanaman x jumlah tanaman", () => {
    assert.equal(
      computeBaseLiter({
        literPerPlant: 0.75,
        plantsCount: 8,
        baseTargetLiter: 5,
      }),
      6
    );
  });

  it("fallback ke base target liter", () => {
    assert.equal(computeBaseLiter({ baseTargetLiter: 5 }), 5);
  });

  it("menolak konfigurasi kosong", () => {
    assert.throws(() => computeBaseLiter({ baseTargetLiter: 0 }));
  });
});

describe("computeDeficitLiter", () => {
  it("sesi auto kurang air menghasilkan defisit positif", () => {
    assert.equal(
      computeDeficitLiter({ kind: "auto", targetLiter: 5, actualLiter: 3 }),
      2
    );
  });

  it("sesi auto kelebihan air menghasilkan defisit negatif", () => {
    assert.equal(
      computeDeficitLiter({ kind: "auto", targetLiter: 5, actualLiter: 7 }),
      -2
    );
  });

  it("sesi missed dihitung defisit penuh", () => {
    assert.equal(computeDeficitLiter({ kind: "missed" }, 5), 5);
  });

  it("manual dan skip tidak memengaruhi defisit", () => {
    assert.equal(computeDeficitLiter({ kind: "manual" }, 5), 0);
    assert.equal(computeDeficitLiter({ kind: "skipped" }, 5), 0);
    assert.equal(computeDeficitLiter({ kind: "none" }, 5), 0);
  });

  it("memakai target fallback bila target sesi tidak ada", () => {
    assert.equal(
      computeDeficitLiter({ kind: "auto", actualLiter: 2 }, 5),
      3
    );
  });
});

describe("computeTarget", () => {
  it("menambahkan kompensasi sesuai defisit", () => {
    const result = computeTarget({ baseLiter: 2, deficitLiter: 0.4 });
    assert.equal(result.compensationLiter, 0.4);
    assert.equal(result.targetLiter, 2.4);
    assert.equal(result.capped, false);
  });

  it("membatasi kompensasi positif ke max% dari base", () => {
    const result = computeTarget({
      baseLiter: 2,
      deficitLiter: 5,
      maxCompensationPct: 20,
    });
    assert.equal(result.compensationLiter, 0.4);
    assert.equal(result.targetLiter, 2.4);
  });

  it("membatasi kompensasi negatif ke max% dari base", () => {
    const result = computeTarget({
      baseLiter: 2,
      deficitLiter: -5,
      maxCompensationPct: 20,
    });
    assert.equal(result.compensationLiter, -0.4);
    assert.equal(result.targetLiter, 1.6);
  });

  it("kompensasi bisa dimatikan", () => {
    const result = computeTarget({
      baseLiter: 2,
      deficitLiter: 5,
      compensationEnabled: false,
    });
    assert.equal(result.compensationLiter, 0);
    assert.equal(result.targetLiter, 2);
  });

  it("menerapkan faktor base", () => {
    const result = computeTarget({
      baseLiter: 2,
      deficitLiter: 0,
      baseFactor: 1.5,
    });
    assert.equal(result.targetLiter, 3);
  });

  it("membatasi target ke batas harian", () => {
    const result = computeTarget({
      baseLiter: 2,
      deficitLiter: 0,
      baseFactor: 1.5,
      dailyLimitLiter: 2.5,
    });
    assert.equal(result.targetLiter, 2.5);
    assert.equal(result.capped, true);
  });

  it("batas harian default 2 x base", () => {
    const result = computeTarget({ baseLiter: 3, deficitLiter: 0 });
    assert.equal(result.dailyLimitLiter, 6);
  });

  it("tidak membiarkan target di bawah batas minimum", () => {
    const result = computeTarget({
      baseLiter: 1,
      deficitLiter: -5,
      maxCompensationPct: 100,
    });
    assert.equal(result.targetLiter, 0.1);
    assert.equal(result.floorApplied, true);
  });
});

describe("computeDailyTarget", () => {
  it("menggabungkan base, defisit, dan kompensasi", () => {
    const result = computeDailyTarget({
      base: { baseTargetLiter: 5 },
      previous: { kind: "auto", targetLiter: 5, actualLiter: 3 },
    });
    assert.equal(result.baseLiter, 5);
    assert.equal(result.deficitLiter, 2);
    assert.equal(result.compensationLiter, 1);
    assert.equal(result.targetLiter, 6);
  });

  it("sesi missed memicu kompensasi penuh", () => {
    const result = computeDailyTarget({
      base: { baseTargetLiter: 5 },
      previous: { kind: "missed" },
    });
    assert.equal(result.targetLiter, 6);
  });

  it("skip hari sebelumnya tidak menambah target", () => {
    const result = computeDailyTarget({
      base: { baseTargetLiter: 5 },
      previous: { kind: "skipped" },
    });
    assert.equal(result.targetLiter, 5);
  });

  it("kelebihan air menurunkan target berikutnya", () => {
    const result = computeDailyTarget({
      base: { baseTargetLiter: 5 },
      previous: { kind: "auto", targetLiter: 5, actualLiter: 7 },
    });
    assert.equal(result.targetLiter, 4);
  });
});

describe("deviation alert", () => {
  it("menghitung deviasi persen", () => {
    assert.equal(computeDeviationPct(5, 5), 0);
    assert.equal(computeDeviationPct(6, 5), 20);
    assert.equal(computeDeviationPct(4, 5), -20);
    assert.equal(computeDeviationPct(4, 0), 0);
  });

  it("memilih alert over/under di atas ambang", () => {
    assert.equal(evaluateDeviationAlert(6, 5, 10), "over_target");
    assert.equal(evaluateDeviationAlert(4, 5, 10), "under_target");
  });

  it("tidak memberi alert di dalam ambang", () => {
    assert.equal(evaluateDeviationAlert(5.4, 5, 10), null);
    assert.equal(evaluateDeviationAlert(4.6, 5, 10), null);
  });
});

describe("evaluatePlanEligibility", () => {
  const base = {
    controlMode: "auto" as const,
    scheduleEnabled: true,
    isScheduledDay: true,
    hasActivePlan: false,
  };

  it("layak dibangun saat auto, aktif, hari jadwal, belum ada plan", () => {
    assert.deepEqual(evaluatePlanEligibility(base), {
      eligible: true,
      reason: "ELIGIBLE",
    });
  });

  it("tidak membangun saat mode manual", () => {
    assert.equal(
      evaluatePlanEligibility({ ...base, controlMode: "manual" }).reason,
      "MODE_MANUAL"
    );
  });

  it("tidak membangun saat jadwal nonaktif", () => {
    assert.equal(
      evaluatePlanEligibility({ ...base, scheduleEnabled: false }).reason,
      "JADWAL_NONAKTIF"
    );
  });

  it("tidak membangun di luar hari jadwal", () => {
    assert.equal(
      evaluatePlanEligibility({ ...base, isScheduledDay: false }).reason,
      "BUKAN_HARI_JADWAL"
    );
  });

  it("tidak membangun ulang jika plan aktif sudah ada", () => {
    assert.equal(
      evaluatePlanEligibility({ ...base, hasActivePlan: true }).reason,
      "PLAN_SUDAH_ADA"
    );
  });
});

describe("time util", () => {
  it("menghitung tanggal WIB melewati tengah malam UTC", () => {
    assert.equal(
      getWibDateString(new Date("2026-12-11T18:30:00Z")),
      "2026-12-12"
    );
  });

  it("menghitung hari WIB", () => {
    assert.equal(getWibWeekday(new Date("2026-12-11T10:00:00Z")), 5); // Jumat
    assert.equal(getWibWeekday(new Date("2026-12-11T18:30:00Z")), 6); // Sabtu
  });

  it("mengonversi jam WIB ke UTC", () => {
    assert.equal(
      parseWibDateTime("2026-12-12", "05:00").toISOString(),
      "2026-12-11T22:00:00.000Z"
    );
    assert.equal(
      parseWibDateTime("2026-12-12", "05:15:00").toISOString(),
      "2026-12-11T22:15:00.000Z"
    );
  });

  it("memeriksa hari jadwal", () => {
    assert.equal(isScheduleDay("2026-12-12", [6]), true);
    assert.equal(isScheduleDay("2026-12-12", [1]), false);
    assert.equal(isScheduleDay("2026-12-12", []), false);
  });

  it("menghitung selisih menit", () => {
    const a = new Date("2026-12-11T22:00:00Z");
    const b = new Date("2026-12-11T22:30:00Z");
    assert.equal(minutesBetween(a, b), 30);
  });

  it("menandai lewat toleransi missed", () => {
    const scheduled = new Date("2026-12-11T22:00:00Z");
    assert.equal(
      isPastMissedTolerance(scheduled, new Date("2026-12-11T22:29:00Z"), 30),
      false
    );
    assert.equal(
      isPastMissedTolerance(scheduled, new Date("2026-12-11T22:31:00Z"), 30),
      true
    );
    assert.equal(
      isPastMissedTolerance(scheduled, new Date("2026-12-11T22:31:00Z"), 0),
      true
    );
  });
});
