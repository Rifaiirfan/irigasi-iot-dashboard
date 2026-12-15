/**
 * Orkestrasi plan harian di server (Supabase).
 *
 * Alur:
 *  1. Saat ESP32 poll / dashboard dibuka, `reconcileDevice` menandai plan
 *     yang sudah lewat toleransi sebagai missed (atau completed jika ada sesi).
 *  2. `ensureDailyPlan` membangun plan hari ini sekali saja (idempoten)
 *     bila mode auto, jadwal aktif, dan hari ini termasuk hari jadwal.
 *  3. Plan membawa `session_id` yang dibuat server; ESP32 memakainya untuk
 *     ingest idempoten.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { AlertType, Device, IrrigationPlan, IrrigationSession } from "@/lib/types";
import {
  computeDailyTarget,
  computeDeviationPct,
  evaluateDeviationAlert,
  evaluatePlanEligibility,
  type PreviousSessionInfo,
} from "./target";
import { resolveExecutionConfig } from "./parallel";
import {
  getWibDateString,
  formatWibTime,
  isPastMissedTolerance,
  isScheduleDay,
  parseWibDateTime,
} from "./time";

type Admin = SupabaseClient;

const DAILY_LIMIT_FACTOR = 2;
const MAX_OVERDUE_PLANS = 10;

export interface AlertInput {
  deviceId: string;
  planId?: string | null;
  sessionId?: string | null;
  wibDate?: string | null;
  type: AlertType;
  severity?: "info" | "warning" | "critical";
  message: string;
  dedupeKey: string;
}

function assertNoError(
  error: { message: string } | null,
  context: string
): void {
  if (error) {
    throw new Error(`${context}: ${error.message}`);
  }
}

/** Alasannya disimpan di `skip_reason` agar bisa ditampilkan di UI. */
export type PlanSkipReason =
  | "DIAKTIFKAN_SETELAH_JADWAL"
  | "MODE_MANUAL"
  | "JADWAL_NONAKTIF"
  | "DILEWATI_MANUAL";

/**
 * Susun data sesi otomatis terakhir sebelum `planDate` untuk menghitung defisit.
 * Hanya sesi auto/auto_offline yang sudah selesai yang dihitung.
 */
export async function getPreviousSessionInfo(
  admin: Admin,
  deviceId: string,
  planDate: string
): Promise<PreviousSessionInfo> {
  const { data, error } = await admin
    .from("sessions")
    .select("target_liter, actual_liter, source, status, wib_date")
    .eq("device_id", deviceId)
    .in("source", ["auto", "auto_offline"])
    .eq("status", "completed")
    .not("wib_date", "is", null)
    .lt("wib_date", planDate)
    .order("wib_date", { ascending: false })
    .order("ended_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  assertNoError(error, "Gagal membaca sesi otomatis terakhir");

  if (!data) {
    return { kind: "none" };
  }

  return {
    kind: "auto",
    targetLiter: data.target_liter as number,
    actualLiter: data.actual_liter as number,
  };
}

export async function raiseAlert(
  admin: Admin,
  input: AlertInput
): Promise<void> {
  const { error } = await admin.from("alerts").upsert(
    {
      device_id: input.deviceId,
      plan_id: input.planId ?? null,
      session_id: input.sessionId ?? null,
      wib_date: input.wibDate ?? null,
      type: input.type,
      severity: input.severity ?? "warning",
      message: input.message,
      dedupe_key: input.dedupeKey,
    },
    { onConflict: "dedupe_key", ignoreDuplicates: true }
  );

  assertNoError(error, "Gagal menyimpan alert");
}

async function markPlanCompleted(admin: Admin, planId: string): Promise<void> {
  const { error } = await admin
    .from("irrigation_plans")
    .update({ status: "completed" })
    .eq("id", planId)
    .eq("status", "active");

  assertNoError(error, "Gagal menandai plan selesai");
}

/**
 * Dipanggil sekali saat sesi selesai (idempoten di sisi ingest):
 * tandai plan selesai, lalu buat alert deviasi / no-flow bila perlu.
 */
export async function finalizeCompletedSession(
  admin: Admin,
  session: IrrigationSession,
  device: Device,
  stopReason: string | null
): Promise<void> {
  if (session.plan_id) {
    await markPlanCompleted(admin, session.plan_id);
  }

  if (session.source !== "manual") {
    const deviation = computeDeviationPct(
      session.actual_liter,
      session.target_liter
    );
    const type = evaluateDeviationAlert(
      session.actual_liter,
      session.target_liter,
      device.deviation_alert_pct
    );

    if (type) {
      await raiseAlert(admin, {
        deviceId: device.id,
        planId: session.plan_id ?? null,
        sessionId: session.id,
        wibDate: session.wib_date ?? null,
        type,
        severity: "warning",
        message: `${type === "over_target" ? "Kelebihan" : "Kekurangan"} air ${Math.abs(
          deviation
        ).toFixed(1)}% dari target ${session.target_liter} L.`,
        dedupeKey: `dev:${type}:${session.id}`,
      });
    }
  }

  if (stopReason === "TIDAK_ADA_ALIRAN") {
    await raiseAlert(admin, {
      deviceId: device.id,
      planId: session.plan_id ?? null,
      sessionId: session.id,
      wibDate: session.wib_date ?? null,
      type: "no_flow",
      severity: "critical",
      message: `Tidak ada aliran terdeteksi saat sesi ${session.source === "manual" ? "manual" : "otomatis"} (target ${session.target_liter} L).`,
      dedupeKey: `noflow:${session.id}`,
    });
  }
}

/**
 * Tandai plan yang sudah lewat toleransi namun tidak punya sesi sebagai missed.
 * Juga membuat alert missed_session dan offline_at_schedule.
 *
 * Penting: panggil dengan `device.last_seen_at` SEBELUM diperbarui oleh poll,
 * agar ketahuan apakah perangkat offline saat jadwal.
 */
export async function reconcileDevice(
  admin: Admin,
  device: Device,
  now: Date = new Date()
): Promise<void> {
  const cutoff = new Date(
    now.getTime() - device.missed_tolerance_minutes * 60_000
  ).toISOString();

  const { data: overdue, error } = await admin
    .from("irrigation_plans")
    .select("*")
    .eq("device_id", device.id)
    .eq("status", "active")
    .lt("scheduled_at", cutoff)
    .order("scheduled_at", { ascending: true })
    .limit(MAX_OVERDUE_PLANS);

  assertNoError(error, "Gagal membaca plan yang terlewat");
  if (!overdue || overdue.length === 0) return;

  const lastSeenMs = device.last_seen_at
    ? new Date(device.last_seen_at).getTime()
    : 0;

  for (const raw of overdue) {
    const plan = raw as IrrigationPlan;
    const scheduledMs = new Date(plan.scheduled_at).getTime();

    if (lastSeenMs < scheduledMs) {
      await raiseAlert(admin, {
        deviceId: device.id,
        planId: plan.id,
        wibDate: plan.plan_date,
        type: "offline_at_schedule",
        severity: "critical",
        message: `Perangkat offline saat jadwal ${plan.plan_date} ${formatWibTime(new Date(plan.scheduled_at))} WIB.`,
        dedupeKey: `offline_sched:${device.id}:${plan.plan_date}`,
      });
    }

    const { data: session, error: sessionErr } = await admin
      .from("sessions")
      .select("id, status")
      .eq("id", plan.session_id)
      .maybeSingle();

    assertNoError(sessionErr, "Gagal membaca sesi plan");

    if (session?.status === "active") {
      // Sesi masih berjalan; jangan tandai missed.
      continue;
    }

    if (!session) {
      // Jika pada tanggal plan sudah ada penyiraman manual yang selesai,
      // jangan hitung sesi terlewat: hari manual tidak menambah defisit.
      const { data: manualSession, error: manualErr } = await admin
        .from("sessions")
        .select("id")
        .eq("device_id", device.id)
        .eq("wib_date", plan.plan_date)
        .eq("status", "completed")
        .eq("source", "manual")
        .limit(1)
        .maybeSingle();

      assertNoError(manualErr, "Gagal memeriksa sesi manual");

      if (manualSession) {
        const { error: manualPlanErr } = await admin
          .from("irrigation_plans")
          .update({
            status: "completed",
            skip_reason: "MANUAL_HARI_ITU",
          })
          .eq("id", plan.id);

        assertNoError(manualPlanErr, "Gagal menandai plan manual");
        continue;
      }

      const { error: upsertErr } = await admin.from("sessions").upsert(
        {
          id: plan.session_id,
          device_id: device.id,
          plan_id: plan.id,
          started_at: plan.scheduled_at,
          ended_at: plan.scheduled_at,
          target_liter: plan.target_liter,
          actual_liter: 0,
          stop_reason: "TIDAK_TERLAKSANA",
          status: "completed",
          wib_date: plan.plan_date,
          source: "auto_offline",
          base_liter: plan.base_liter,
          deficit_liter: plan.deficit_liter,
          compensation_liter: plan.compensation_liter,
          deviation_pct: -100,
        },
        { onConflict: "id", ignoreDuplicates: true }
      );

      assertNoError(upsertErr, "Gagal mencatat sesi terlewat");

      await raiseAlert(admin, {
        deviceId: device.id,
        planId: plan.id,
        sessionId: plan.session_id,
        wibDate: plan.plan_date,
        type: "missed_session",
        severity: "critical",
        message: `Sesi otomatis ${plan.plan_date} tidak terlaksana (target ${plan.target_liter} L).`,
        dedupeKey: `missed:${device.id}:${plan.plan_date}`,
      });
    }

    await markPlanCompleted(admin, plan.id);
  }
}

async function getLatestPlanForDate(
  admin: Admin,
  deviceId: string,
  planDate: string
): Promise<IrrigationPlan | null> {
  const { data, error } = await admin
    .from("irrigation_plans")
    .select("*")
    .eq("device_id", deviceId)
    .eq("plan_date", planDate)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();

  assertNoError(error, "Gagal membaca plan harian");
  return (data as IrrigationPlan | null) ?? null;
}

async function buildTargetForDate(
  admin: Admin,
  device: Device,
  planDate: string
) {
  const previous = await getPreviousSessionInfo(admin, device.id, planDate);

  return computeDailyTarget({
    base: {
      dosageLiterPerM2: device.dosage_liter_per_m2,
      areaM2: device.area_m2,
      plantsCount: device.plants_count,
      literPerPlant: device.liter_per_plant,
      baseTargetLiter: device.base_target_liter,
    },
    previous,
    compensationEnabled: device.compensation_enabled,
    maxCompensationPct: device.max_compensation_pct,
    dailyLimitLiter: device.daily_limit_liter,
    dailyLimitFactor: DAILY_LIMIT_FACTOR,
  });
}

/**
 * Pastikan plan hari ini ada (atau kembalikan plan terakhir yang relevan).
 * Idempoten: pemanggilan berulang tidak membuat plan baru.
 */
export async function ensureDailyPlan(
  admin: Admin,
  device: Device,
  now: Date = new Date()
): Promise<IrrigationPlan | null> {
  const planDate = getWibDateString(now);

  await reconcileDevice(admin, device, now);

  const latest = await getLatestPlanForDate(admin, device.id, planDate);
  if (latest && latest.status !== "superseded") {
    return latest;
  }

  const eligibility = evaluatePlanEligibility({
    controlMode: device.control_mode,
    scheduleEnabled: device.schedule_enabled,
    isScheduledDay: isScheduleDay(planDate, device.schedule_days),
    hasActivePlan: false,
  });

  if (!eligibility.eligible) {
    return null;
  }

  const scheduledAt = parseWibDateTime(planDate, device.schedule_time);
  const targets = await buildTargetForDate(admin, device, planDate);
  const version = (latest?.version ?? 0) + 1;
  const tooLate = isPastMissedTolerance(
    scheduledAt,
    now,
    device.missed_tolerance_minutes
  );

  // Perangkat dianggap offline saat jadwal bila `last_seen_at` (sebelum
  // poll ini) lebih lama dari jam jadwal hari ini.
  const offlineAtSchedule =
    !device.last_seen_at ||
    new Date(device.last_seen_at).getTime() < scheduledAt.getTime();

  // Plan yang baru dibangun setelah lewat toleransi:
  // - perangkat offline saat jadwal -> simpan sebagai plan aktif lalu
  //   rekonsiliasi mencatat sesi terlewat + alert (defisit penuh).
  // - perangkat online (auto baru diaktifkan) -> plan skipped tanpa penalti.
  const missWithoutRunning = tooLate && offlineAtSchedule;

  const exec = resolveExecutionConfig(device);

  const { data, error } = await admin
    .from("irrigation_plans")
    .insert({
      device_id: device.id,
      plan_date: planDate,
      version,
      status: tooLate && !offlineAtSchedule ? "skipped" : "active",
      scheduled_at: scheduledAt.toISOString(),
      base_liter: targets.baseLiter,
      deficit_liter: targets.deficitLiter,
      compensation_liter: targets.compensationLiter,
      target_liter: targets.targetLiter,
      daily_limit_liter: targets.dailyLimitLiter,
      skip_reason: tooLate
        ? offlineAtSchedule
          ? "TERLEWAT_OFFLINE"
          : "DIAKTIFKAN_SETELAH_JADWAL"
        : null,
      execution_mode: exec.executionMode,
      staggered_open_delay_seconds: exec.staggeredOpenDelaySeconds,
      max_solenoid_open: exec.maxSolenoidOpen,
      timeout_per_plant_minutes: exec.timeoutPerPlantMinutes,
    })
    .select("*")
    .single();

  if (error) {
    // Balapan antar poll: plan aktif sudah dibuat proses lain.
    if (error.code === "23505") {
      return getLatestPlanForDate(admin, device.id, planDate);
    }
    throw new Error(`Gagal membuat plan harian: ${error.message}`);
  }

  const plan = data as IrrigationPlan;

  // session_id sengaja null: sesi baru dibuat saat ESP32 mulai menyiram,
  // sedangkan decision log dibuat sekarang. Hubungannya lewat plan_id.
  const { error: logErr } = await admin.from("decision_logs").insert({
    device_id: device.id,
    plan_id: plan.id,
    session_id: null,
    wib_date: planDate,
    base_liter: targets.baseLiter,
    deficit_liter: targets.deficitLiter,
    compensation_liter: targets.compensationLiter,
    target_liter: targets.targetLiter,
    daily_limit_liter: targets.dailyLimitLiter,
    capped: targets.capped,
    inputs: {
      baseFactor: targets.baseFactor,
      compensationEnabled: device.compensation_enabled,
      maxCompensationPct: device.max_compensation_pct,
      dailyLimitFactor: DAILY_LIMIT_FACTOR,
      tooLate,
      offlineAtSchedule,
    },
  });

  assertNoError(logErr, "Gagal menyimpan decision log");

  if (missWithoutRunning) {
    // Rekonsiliasi kedua: plan langsung lewat toleransi, jadi dicatat
    // sebagai sesi `auto_offline` + alert missed/offline.
    await reconcileDevice(admin, device, now);
    return getLatestPlanForDate(admin, device.id, planDate);
  }

  return plan;
}

/**
 * Lewati sesi hari ini. Firmware akan menerima plan berstatus `skipped`
 * (versi baru) sehingga menyimpan/mengeksekusi plan lama dibatalkan.
 */
export async function skipTodayPlan(
  admin: Admin,
  device: Device,
  now: Date = new Date()
): Promise<IrrigationPlan | null> {
  const planDate = getWibDateString(now);
  const latest = await getLatestPlanForDate(admin, device.id, planDate);

  if (!latest) {
    return null;
  }
  if (latest.status === "completed" || latest.status === "skipped") {
    return latest;
  }
  if (latest.status === "superseded") {
    return null;
  }

  const { data, error } = await admin
    .from("irrigation_plans")
    .update({
      status: "skipped",
      skip_reason: "DILEWATI_MANUAL",
      version: latest.version + 1,
    })
    .eq("id", latest.id)
    .select("*")
    .single();

  assertNoError(error, "Gagal melewati plan hari ini");
  return data as IrrigationPlan;
}

/**
 * Batalkan plan aktif hari ini (dipakai saat mode auto dimatikan
 * atau jadwal dinonaktifkan). Firmware butuh plan `skipped` agar tahu
 * harus membatalkan plan yang sudah tersimpan.
 */
export async function cancelTodayPlan(
  admin: Admin,
  deviceId: string,
  reason: PlanSkipReason,
  now: Date = new Date()
): Promise<void> {
  const planDate = getWibDateString(now);

  const { data, error } = await admin
    .from("irrigation_plans")
    .select("id, version")
    .eq("device_id", deviceId)
    .eq("plan_date", planDate)
    .eq("status", "active")
    .maybeSingle();

  assertNoError(error, "Gagal membaca plan aktif");
  if (!data) return;

  const { error: updateErr } = await admin
    .from("irrigation_plans")
    .update({
      status: "skipped",
      skip_reason: reason,
      version: (data.version as number) + 1,
    })
    .eq("id", data.id)
    .eq("status", "active");

  assertNoError(updateErr, "Gagal membatalkan plan hari ini");
}

/** Tandai plan aktif hari ini superseded agar poll berikutnya membangun ulang. */
export async function supersedeTodayPlan(
  admin: Admin,
  deviceId: string,
  now: Date = new Date()
): Promise<void> {
  const planDate = getWibDateString(now);

  const { error } = await admin
    .from("irrigation_plans")
    .update({ status: "superseded", superseded_at: now.toISOString() })
    .eq("device_id", deviceId)
    .eq("plan_date", planDate)
    .eq("status", "active");

  assertNoError(error, "Gagal memperbarui plan hari ini");
}

export async function hasActiveSession(
  admin: Admin,
  deviceId: string
): Promise<boolean> {
  const { data, error } = await admin
    .from("sessions")
    .select("id")
    .eq("device_id", deviceId)
    .eq("status", "active")
    .limit(1)
    .maybeSingle();

  assertNoError(error, "Gagal memeriksa sesi aktif");
  return Boolean(data);
}

/**
 * Payload plan yang dikirim ke ESP32 lewat GET /api/command.
 * Sengaja ramping dan hanya memuat yang dibutuhkan firmware.
 */
export function toPlanPayload(plan: IrrigationPlan, device?: Device) {
  const exec = device ? resolveExecutionConfig(device) : null;

  return {
    planId: plan.id,
    planDate: plan.plan_date,
    version: plan.version,
    status: plan.status,
    sessionId: plan.session_id,
    scheduledAt: plan.scheduled_at,
    targetLiter: plan.target_liter,
    baseLiter: plan.base_liter,
    deficitLiter: plan.deficit_liter,
    compensationLiter: plan.compensation_liter,
    skipReason: plan.skip_reason,
    missedToleranceMinutes: device?.missed_tolerance_minutes ?? 30,
    executionMode: exec?.executionMode ?? "berurutan",
    staggeredOpenDelaySeconds: exec?.staggeredOpenDelaySeconds ?? 2,
    maxSolenoidOpen: exec?.maxSolenoidOpen ?? null,
    timeoutPerPlantMinutes: exec?.timeoutPerPlantMinutes ?? 240,
  };
}

export type PlanPayload = ReturnType<typeof toPlanPayload>;

export type SessionRow = IrrigationSession;
