import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  allocateTargetsWithDailyLimit,
  computeOpenOffsetsMs,
  computePlantDeadlineMs,
  DEFAULT_EXECUTION_MODE,
  effectiveConcurrency,
  isExecutionMode,
  isStuckWithoutFlow,
  resolveExecutionConfig,
  validateExecutionConfig,
  type ExecutionConfig,
} from "./parallel.ts";

const paralel: ExecutionConfig = {
  executionMode: "paralel",
  staggeredOpenDelaySeconds: 2,
  maxSolenoidOpen: null,
  timeoutPerPlantMinutes: 240,
};

describe("isExecutionMode", () => {
  it("menerima berurutan dan paralel", () => {
    assert.equal(isExecutionMode("berurutan"), true);
    assert.equal(isExecutionMode("paralel"), true);
  });

  it("menolak nilai lain", () => {
    assert.equal(isExecutionMode("sequential"), false);
    assert.equal(isExecutionMode(null), false);
    assert.equal(isExecutionMode(undefined), false);
    assert.equal(isExecutionMode(2), false);
  });
});

describe("resolveExecutionConfig", () => {
  it("memakai default berurutan untuk device lama (kolom null)", () => {
    const config = resolveExecutionConfig({
      execution_mode: null as unknown as "berurutan",
      staggered_open_delay_seconds: null as unknown as number,
      max_solenoid_open: null,
      timeout_per_plant_minutes: null as unknown as number,
    });

    assert.equal(config.executionMode, DEFAULT_EXECUTION_MODE);
    assert.equal(config.executionMode, "berurutan");
    assert.equal(config.staggeredOpenDelaySeconds, 2);
    assert.equal(config.maxSolenoidOpen, null);
    assert.equal(config.timeoutPerPlantMinutes, 240);
  });

  it("mempertahankan nilai valid dari database", () => {
    const config = resolveExecutionConfig({
      execution_mode: "paralel",
      staggered_open_delay_seconds: 5,
      max_solenoid_open: 3,
      timeout_per_plant_minutes: 90,
    });

    assert.deepEqual(config, {
      executionMode: "paralel",
      staggeredOpenDelaySeconds: 5,
      maxSolenoidOpen: 3,
      timeoutPerPlantMinutes: 90,
    });
  });

  it("menolak nilai tidak wajar dan kembali ke default", () => {
    const config = resolveExecutionConfig({
      execution_mode: "ngawur" as unknown as "berurutan",
      staggered_open_delay_seconds: -4,
      max_solenoid_open: 0,
      timeout_per_plant_minutes: 0,
    });

    assert.equal(config.executionMode, "berurutan");
    assert.equal(config.staggeredOpenDelaySeconds, 2);
    assert.equal(config.maxSolenoidOpen, null);
    assert.equal(config.timeoutPerPlantMinutes, 240);
  });
});

describe("validateExecutionConfig", () => {
  it("menerima konfigurasi paralel yang valid", () => {
    assert.deepEqual(
      validateExecutionConfig({
        executionMode: "paralel",
        staggeredOpenDelaySeconds: 2,
        maxSolenoidOpen: 4,
        timeoutPerPlantMinutes: 120,
      }),
      { ok: true }
    );
  });

  it("menerima maxSolenoidOpen null (tanpa batas)", () => {
    assert.deepEqual(validateExecutionConfig({ maxSolenoidOpen: null }), {
      ok: true,
    });
  });

  it("menerima objek kosong (tidak ada field yang diubah)", () => {
    assert.deepEqual(validateExecutionConfig({}), { ok: true });
  });

  it("menolak executionMode tidak dikenal", () => {
    const res = validateExecutionConfig({ executionMode: "acak" });
    assert.equal(res.ok, false);
    assert.match(res.error ?? "", /executionMode/);
  });

  it("menolak jeda di luar 0-300 detik", () => {
    assert.equal(
      validateExecutionConfig({ staggeredOpenDelaySeconds: -1 }).ok,
      false
    );
    assert.equal(
      validateExecutionConfig({ staggeredOpenDelaySeconds: 301 }).ok,
      false
    );
    assert.equal(
      validateExecutionConfig({ staggeredOpenDelaySeconds: NaN }).ok,
      false
    );
  });

  it("menolak maxSolenoidOpen di luar 1-1000", () => {
    assert.equal(validateExecutionConfig({ maxSolenoidOpen: 0 }).ok, false);
    assert.equal(validateExecutionConfig({ maxSolenoidOpen: 1001 }).ok, false);
  });

  it("menolak timeout di luar 1-1440 menit", () => {
    assert.equal(
      validateExecutionConfig({ timeoutPerPlantMinutes: 0 }).ok,
      false
    );
    assert.equal(
      validateExecutionConfig({ timeoutPerPlantMinutes: 1441 }).ok,
      false
    );
  });
});

describe("computeOpenOffsetsMs", () => {
  it("mode paralel membuka tiap petak dengan jeda berurutan", () => {
    assert.deepEqual(computeOpenOffsetsMs(3, paralel), [0, 2000, 4000]);
  });

  it("jeda 0 berarti semua terbuka bersamaan", () => {
    assert.deepEqual(
      computeOpenOffsetsMs(3, { ...paralel, staggeredOpenDelaySeconds: 0 }),
      [0, 0, 0]
    );
  });

  it("mode berurutan tidak memakai offset paralel", () => {
    assert.deepEqual(
      computeOpenOffsetsMs(3, { ...paralel, executionMode: "berurutan" }),
      [0, 0, 0]
    );
  });

  it("mengembalikan array kosong untuk 0 petak", () => {
    assert.deepEqual(computeOpenOffsetsMs(0, paralel), []);
  });
});

describe("effectiveConcurrency", () => {
  it("null berarti semua petak boleh terbuka bersamaan", () => {
    assert.equal(effectiveConcurrency(5, paralel), 5);
  });

  it("dibatasi oleh maxSolenoidOpen", () => {
    assert.equal(
      effectiveConcurrency(5, { ...paralel, maxSolenoidOpen: 2 }),
      2
    );
  });

  it("tidak melebihi jumlah petak", () => {
    assert.equal(
      effectiveConcurrency(2, { ...paralel, maxSolenoidOpen: 10 }),
      2
    );
  });

  it("minimal 1 selama ada petak", () => {
    assert.equal(effectiveConcurrency(3, { ...paralel, maxSolenoidOpen: 0 }), 1);
  });
});

describe("computePlantDeadlineMs", () => {
  it("timeout dihitung dari waktu buka petak", () => {
    const openAt = 1_000_000;
    const deadline = computePlantDeadlineMs(openAt, {
      ...paralel,
      timeoutPerPlantMinutes: 30,
    });
    assert.equal(deadline, openAt + 30 * 60_000);
  });
});

describe("isStuckWithoutFlow", () => {
  it("terdeteksi macet bila lewat ambang tanpa pulsa", () => {
    assert.equal(
      isStuckWithoutFlow({
        openAtMs: 0,
        nowMs: 61_000,
        flowPulseDetected: false,
        thresholdSeconds: 60,
      }),
      true
    );
  });

  it("belum macet bila masih di bawah ambang", () => {
    assert.equal(
      isStuckWithoutFlow({
        openAtMs: 0,
        nowMs: 30_000,
        flowPulseDetected: false,
        thresholdSeconds: 60,
      }),
      false
    );
  });

  it("tidak macet bila ada pulsa aliran", () => {
    assert.equal(
      isStuckWithoutFlow({
        openAtMs: 0,
        nowMs: 999_000,
        flowPulseDetected: true,
        thresholdSeconds: 60,
      }),
      false
    );
  });
});

describe("allocateTargetsWithDailyLimit", () => {
  it("tanpa batas harian mengembalikan target apa adanya", () => {
    assert.deepEqual(allocateTargetsWithDailyLimit([2, 3, 4], null), [2, 3, 4]);
  });

  it("total di bawah batas tidak dipangkas", () => {
    assert.deepEqual(allocateTargetsWithDailyLimit([2, 3], 10), [2, 3]);
  });

  it("memangkas proporsional agar total tidak melebihi batas harian", () => {
    const result = allocateTargetsWithDailyLimit([4, 4, 4], 6);
    const total = result.reduce((sum, v) => sum + v, 0);
    assert.ok(total <= 6.0001, `total ${total} harus ≤ 6`);
    assert.deepEqual(result, [2, 2, 2]);
  });

  it("menjaga proporsi antar petak", () => {
    const result = allocateTargetsWithDailyLimit([2, 6], 4);
    assert.deepEqual(result, [1, 3]);
  });

  it("mengembalikan array kosong untuk 0 petak", () => {
    assert.deepEqual(allocateTargetsWithDailyLimit([], 5), []);
  });
});
