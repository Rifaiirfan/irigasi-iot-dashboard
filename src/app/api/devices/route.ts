import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { DEVICE_ID_REGEX } from "@/lib/types";
import {
  cancelTodayPlan,
  hasActiveSession,
  supersedeTodayPlan,
} from "@/lib/irrigation/plan-service";
import { validateExecutionConfig } from "@/lib/irrigation/parallel";

interface DeviceBody {
  id?: string;
  name?: string;
  ownerName?: string;
  defaultTargetLiter?: number;

  controlMode?: "manual" | "auto";
  scheduleEnabled?: boolean;
  scheduleTime?: string;
  scheduleDays?: number[];
  staggerMinutes?: number;
  baseTargetLiter?: number;
  dosageLiterPerM2?: number | null;
  areaM2?: number | null;
  plantsCount?: number | null;
  literPerPlant?: number | null;
  dailyLimitLiter?: number | null;
  compensationEnabled?: boolean;
  maxCompensationPct?: number;
  missedToleranceMinutes?: number;
  deviationAlertPct?: number;

  // Parallel mode fields
  executionMode?: "berurutan" | "paralel";
  staggeredOpenDelaySeconds?: number;
  maxSolenoidOpen?: number | null;
  timeoutPerPlantMinutes?: number;
}

const SCHEDULE_TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

function has(body: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(body, key);
}

function isNumberInRange(
  value: unknown,
  min: number,
  max: number
): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max
  );
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: DeviceBody;
  try {
    body = (await request.json()) as DeviceBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const id = typeof body.id === "string" ? body.id.trim() : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const ownerName =
    typeof body.ownerName === "string" ? body.ownerName.trim() : "";
  const defaultTarget =
    typeof body.defaultTargetLiter === "number" &&
    Number.isFinite(body.defaultTargetLiter) &&
    body.defaultTargetLiter > 0
      ? body.defaultTargetLiter
      : 2.0;

  if (!DEVICE_ID_REGEX.test(id)) {
    return NextResponse.json(
      { error: "ID petak hanya boleh huruf, angka, '-' atau '_' (maks 64)." },
      { status: 400 }
    );
  }
  if (!name || name.length > 64) {
    return NextResponse.json(
      { error: "Nama petak wajib diisi (maks 64 karakter)." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("devices")
    .select("id")
    .eq("id", id)
    .maybeSingle();

  if (existing) {
    return NextResponse.json(
      { error: `Petak dengan ID '${id}' sudah terdaftar.` },
      { status: 409 }
    );
  }

  const { data, error } = await admin
    .from("devices")
    .insert({
      id,
      name,
      owner_name: ownerName || null,
      last_target_liter: defaultTarget,
      base_target_liter: defaultTarget,
      // Device baru default mode paralel (device lama tetap 'berurutan' dari default DB)
      execution_mode: "paralel",
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json(
      { error: "Gagal menambah petak. Pastikan kolom owner_name sudah ada di Supabase." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, device: data }, { status: 201 });
}

export async function PATCH(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: DeviceBody;
  try {
    body = (await request.json()) as DeviceBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const id = typeof body.id === "string" ? body.id.trim() : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const ownerName =
    typeof body.ownerName === "string" ? body.ownerName.trim() : "";

  if (!DEVICE_ID_REGEX.test(id)) {
    return NextResponse.json({ error: "Invalid device ID" }, { status: 400 });
  }

  const updateData: Record<string, unknown> = {};

  if (has(body, "name")) {
    if (!name || name.length > 64) {
      return NextResponse.json(
        { error: "Nama petak wajib diisi (maks 64 karakter)." },
        { status: 400 }
      );
    }
    updateData.name = name;
  }

  if (has(body, "ownerName")) {
    updateData.owner_name = ownerName || null;
  }

  if (
    typeof body.defaultTargetLiter === "number" &&
    Number.isFinite(body.defaultTargetLiter) &&
    body.defaultTargetLiter > 0
  ) {
    updateData.last_target_liter = body.defaultTargetLiter;
    updateData.base_target_liter = body.defaultTargetLiter;
  }

  if (has(body, "controlMode")) {
    if (body.controlMode !== "manual" && body.controlMode !== "auto") {
      return NextResponse.json(
        { error: "controlMode harus 'manual' atau 'auto'." },
        { status: 400 }
      );
    }
    updateData.control_mode = body.controlMode;
  }

  if (has(body, "scheduleEnabled")) {
    if (typeof body.scheduleEnabled !== "boolean") {
      return NextResponse.json(
        { error: "scheduleEnabled harus boolean." },
        { status: 400 }
      );
    }
    updateData.schedule_enabled = body.scheduleEnabled;
  }

  if (has(body, "scheduleTime")) {
    if (
      typeof body.scheduleTime !== "string" ||
      !SCHEDULE_TIME_REGEX.test(body.scheduleTime)
    ) {
      return NextResponse.json(
        { error: "scheduleTime harus format HH:MM (WIB)." },
        { status: 400 }
      );
    }
    updateData.schedule_time = body.scheduleTime;
  }

  if (has(body, "scheduleDays")) {
    if (
      !Array.isArray(body.scheduleDays) ||
      body.scheduleDays.length === 0 ||
      body.scheduleDays.some(
        (day) => !Number.isInteger(day) || day < 1 || day > 7
      )
    ) {
      return NextResponse.json(
        { error: "scheduleDays harus berisi angka 1-7 (Senin-Minggu)." },
        { status: 400 }
      );
    }
    updateData.schedule_days = Array.from(new Set(body.scheduleDays)).sort(
      (a, b) => a - b
    );
  }

  if (has(body, "staggerMinutes")) {
    if (!isNumberInRange(body.staggerMinutes, 0, 1440)) {
      return NextResponse.json(
        { error: "staggerMinutes harus 0-1440." },
        { status: 400 }
      );
    }
    updateData.stagger_minutes = Math.round(body.staggerMinutes);
  }

  if (has(body, "baseTargetLiter")) {
    if (!isNumberInRange(body.baseTargetLiter, 0.1, 10000)) {
      return NextResponse.json(
        { error: "baseTargetLiter harus 0.1-10000." },
        { status: 400 }
      );
    }
    updateData.base_target_liter = body.baseTargetLiter;
  }

  if (has(body, "dosageLiterPerM2")) {
    if (
      body.dosageLiterPerM2 !== null &&
      !isNumberInRange(body.dosageLiterPerM2, 0.001, 1000)
    ) {
      return NextResponse.json(
        { error: "dosageLiterPerM2 harus > 0 atau null." },
        { status: 400 }
      );
    }
    updateData.dosage_liter_per_m2 = body.dosageLiterPerM2;
  }

  if (has(body, "areaM2")) {
    if (
      body.areaM2 !== null &&
      !isNumberInRange(body.areaM2, 0.001, 100000)
    ) {
      return NextResponse.json(
        { error: "areaM2 harus > 0 atau null." },
        { status: 400 }
      );
    }
    updateData.area_m2 = body.areaM2;
  }

  if (has(body, "plantsCount")) {
    if (
      body.plantsCount !== null &&
      !isNumberInRange(body.plantsCount, 1, 100000)
    ) {
      return NextResponse.json(
        { error: "plantsCount harus bilangan bulat > 0 atau null." },
        { status: 400 }
      );
    }
    updateData.plants_count =
      body.plantsCount === null ? null : Math.round(body.plantsCount);
  }

  if (has(body, "literPerPlant")) {
    if (
      body.literPerPlant !== null &&
      !isNumberInRange(body.literPerPlant, 0.001, 1000)
    ) {
      return NextResponse.json(
        { error: "literPerPlant harus > 0 atau null." },
        { status: 400 }
      );
    }
    updateData.liter_per_plant = body.literPerPlant;
  }

  if (has(body, "dailyLimitLiter")) {
    if (
      body.dailyLimitLiter !== null &&
      !isNumberInRange(body.dailyLimitLiter, 0.1, 10000)
    ) {
      return NextResponse.json(
        { error: "dailyLimitLiter harus > 0 atau null." },
        { status: 400 }
      );
    }
    updateData.daily_limit_liter = body.dailyLimitLiter;
  }

  if (has(body, "compensationEnabled")) {
    if (typeof body.compensationEnabled !== "boolean") {
      return NextResponse.json(
        { error: "compensationEnabled harus boolean." },
        { status: 400 }
      );
    }
    updateData.compensation_enabled = body.compensationEnabled;
  }

  if (has(body, "maxCompensationPct")) {
    if (!isNumberInRange(body.maxCompensationPct, 0, 100)) {
      return NextResponse.json(
        { error: "maxCompensationPct harus 0-100." },
        { status: 400 }
      );
    }
    updateData.max_compensation_pct = body.maxCompensationPct;
  }

  if (has(body, "missedToleranceMinutes")) {
    if (!isNumberInRange(body.missedToleranceMinutes, 0, 1440)) {
      return NextResponse.json(
        { error: "missedToleranceMinutes harus 0-1440." },
        { status: 400 }
      );
    }
    updateData.missed_tolerance_minutes = Math.round(
      body.missedToleranceMinutes
    );
  }

  if (has(body, "deviationAlertPct")) {
    if (!isNumberInRange(body.deviationAlertPct, 0, 100)) {
      return NextResponse.json(
        { error: "deviationAlertPct harus 0-100." },
        { status: 400 }
      );
    }
    updateData.deviation_alert_pct = body.deviationAlertPct;
  }

  // Parallel mode fields (validasi terpusat di lib/irrigation/parallel.ts)
  const execValidation = validateExecutionConfig({
    executionMode: has(body, "executionMode") ? body.executionMode : undefined,
    staggeredOpenDelaySeconds: has(body, "staggeredOpenDelaySeconds")
      ? body.staggeredOpenDelaySeconds
      : undefined,
    maxSolenoidOpen: has(body, "maxSolenoidOpen")
      ? body.maxSolenoidOpen
      : undefined,
    timeoutPerPlantMinutes: has(body, "timeoutPerPlantMinutes")
      ? body.timeoutPerPlantMinutes
      : undefined,
  });

  if (!execValidation.ok) {
    return NextResponse.json(
      { error: execValidation.error },
      { status: 400 }
    );
  }

  if (has(body, "executionMode")) {
    updateData.execution_mode = body.executionMode;
  }
  if (has(body, "staggeredOpenDelaySeconds")) {
    updateData.staggered_open_delay_seconds = Math.round(
      body.staggeredOpenDelaySeconds as number
    );
  }
  if (has(body, "maxSolenoidOpen")) {
    updateData.max_solenoid_open =
      body.maxSolenoidOpen === null
        ? null
        : Math.round(body.maxSolenoidOpen as number);
  }
  if (has(body, "timeoutPerPlantMinutes")) {
    updateData.timeout_per_plant_minutes = Math.round(
      body.timeoutPerPlantMinutes as number
    );
  }

  const admin = createAdminClient();

  if (Object.keys(updateData).length === 0) {
    return NextResponse.json(
      { error: "Tidak ada data yang diubah." },
      { status: 400 }
    );
  }

  const { data, error } = await admin
    .from("devices")
    .update(updateData)
    .eq("id", id)
    .select("*")
    .single();

  if (error) {
    if (error.code === "PGRST116") {
      return NextResponse.json(
        { error: "Petak tidak ditemukan." },
        { status: 404 }
      );
    }
    return NextResponse.json(
      { error: "Gagal memperbarui data petak." },
      { status: 500 }
    );
  }

  // Perubahan jadwal berlaku hari ini hanya jika belum ada sesi berjalan.
  const scheduleChanged = [
    "controlMode",
    "scheduleEnabled",
    "scheduleTime",
    "scheduleDays",
    "staggerMinutes",
    "baseTargetLiter",
    "dosageLiterPerM2",
    "areaM2",
    "plantsCount",
    "literPerPlant",
    "dailyLimitLiter",
    "compensationEnabled",
    "maxCompensationPct",
    "missedToleranceMinutes",
    "deviationAlertPct",
    "defaultTargetLiter",
  ].some((key) => has(body, key));

  if (scheduleChanged) {
    const running = await hasActiveSession(admin, id);

    if (!running) {
      const autoDisabled =
        data.control_mode === "manual" || data.schedule_enabled === false;

      if (autoDisabled) {
        await cancelTodayPlan(
          admin,
          id,
          data.control_mode === "manual" ? "MODE_MANUAL" : "JADWAL_NONAKTIF"
        );
      } else {
        await supersedeTodayPlan(admin, id);
      }
    }
  }

  return NextResponse.json({ ok: true, device: data });
}

export async function DELETE(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const id = (searchParams.get("id") ?? "").trim();

  if (!DEVICE_ID_REGEX.test(id)) {
    return NextResponse.json({ error: "Invalid device ID" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { error } = await admin.from("devices").delete().eq("id", id);

  if (error) {
    return NextResponse.json(
      { error: "Gagal menghapus petak/pengelola." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
