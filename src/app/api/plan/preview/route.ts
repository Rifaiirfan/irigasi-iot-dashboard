import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { DEVICE_ID_REGEX, type Device, type IrrigationPlan } from "@/lib/types";
import { computeDailyTarget, evaluatePlanEligibility } from "@/lib/irrigation/target";
import {
  getPreviousSessionInfo,
  reconcileDevice,
} from "@/lib/irrigation/plan-service";
import {
  getWibDateString,
  isScheduleDay,
  parseWibDateTime,
} from "@/lib/irrigation/time";
import { resolveExecutionConfig } from "@/lib/irrigation/parallel";

const DAILY_LIMIT_FACTOR = 2;

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const deviceId = searchParams.get("deviceId") ?? "";

  if (!DEVICE_ID_REGEX.test(deviceId)) {
    return NextResponse.json({ error: "Invalid deviceId" }, { status: 400 });
  }

  const admin = createAdminClient();
  const now = new Date();
  const planDate = getWibDateString(now);

  const { data: deviceRaw, error: deviceErr } = await admin
    .from("devices")
    .select("*")
    .eq("id", deviceId)
    .maybeSingle();

  if (deviceErr) {
    return NextResponse.json(
      { error: "Database error fetching device" },
      { status: 500 }
    );
  }
  if (!deviceRaw) {
    return NextResponse.json({ error: "Device not found" }, { status: 404 });
  }

  const device = deviceRaw as Device;

  try {
    // Preview tidak boleh menulis plan, tetapi rekonsiliasi sesi terlewat aman.
    await reconcileDevice(admin, device, now);

    const { data: existingRaw } = await admin
      .from("irrigation_plans")
      .select("*")
      .eq("device_id", deviceId)
      .eq("plan_date", planDate)
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle();

    const existing = (existingRaw as IrrigationPlan | null) ?? null;
    const activePlan = existing?.status === "active" ? existing : null;
    const scheduledAt = parseWibDateTime(planDate, device.schedule_time);
    const scheduledDay = isScheduleDay(planDate, device.schedule_days);

    const previous = await getPreviousSessionInfo(admin, deviceId, planDate);
    const computed = computeDailyTarget({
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

    const eligibility = evaluatePlanEligibility({
      controlMode: device.control_mode,
      scheduleEnabled: device.schedule_enabled,
      isScheduledDay: scheduledDay,
      hasActivePlan: Boolean(activePlan),
    });

    const execConfig = resolveExecutionConfig(device);

    return NextResponse.json({
      deviceId,
      planDate,
      timezone: device.timezone,
      scheduledAt: scheduledAt.toISOString(),
      scheduledTime: device.schedule_time.slice(0, 5),
      scheduledDay,
      eligibility,
      existingPlan: existing
        ? {
            id: existing.id,
            version: existing.version,
            status: existing.status,
            targetLiter: existing.target_liter,
            skipReason: existing.skip_reason,
          }
        : null,
      previous,
      target: activePlan
        ? {
            baseLiter: activePlan.base_liter,
            deficitLiter: activePlan.deficit_liter,
            compensationLiter: activePlan.compensation_liter,
            targetLiter: activePlan.target_liter,
            dailyLimitLiter: activePlan.daily_limit_liter,
            capped: activePlan.target_liter >= activePlan.daily_limit_liter,
            floorApplied: false,
            baseFactor: computed.baseFactor,
            rawTargetLiter: computed.rawTargetLiter,
          }
        : computed,
      executionMode: execConfig.executionMode,
      staggeredOpenDelaySeconds: execConfig.staggeredOpenDelaySeconds,
      maxSolenoidOpen: execConfig.maxSolenoidOpen,
      timeoutPerPlantMinutes: execConfig.timeoutPerPlantMinutes,
    });
  } catch (error) {
    console.error("[plan/preview] error:", error);
    return NextResponse.json(
      { error: "Failed to preview plan" },
      { status: 500 }
    );
  }
}
