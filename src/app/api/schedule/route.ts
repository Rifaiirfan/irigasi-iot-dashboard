import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { DEVICE_ID_REGEX, type Device } from "@/lib/types";
import { isValidScheduleTime, normalizeScheduleDays } from "@/lib/schedule";

interface ScheduleItemBody {
  id: string;
  schedule_enabled: boolean;
  schedule_time: string;
  schedule_days: number[];
  base_target_liter: number;
  execution_mode: "berurutan" | "paralel";
  staggered_open_delay_seconds: number;
  max_solenoid_open: number | null;
  timeout_per_plant_minutes: number;
  compensation_enabled: boolean;
  max_compensation_pct: number;
  daily_limit_liter: number | null;
  missed_tolerance_minutes: number;
}

function isIntInRange(value: unknown, min: number, max: number): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
  );
}

function isNumberInRange(value: unknown, min: number, max: number): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max
  );
}

function validateItem(item: ScheduleItemBody): string | null {
  if (!item || typeof item !== "object") return "Format petak tidak valid.";
  if (typeof item.id !== "string" || !DEVICE_ID_REGEX.test(item.id)) {
    return "ID petak tidak valid.";
  }
  if (typeof item.schedule_enabled !== "boolean") {
    return `Nilai "ikut jadwal" untuk ${item.id} tidak valid.`;
  }
  if (!isValidScheduleTime(item.schedule_time)) {
    return `Jam jadwal ${item.id} harus format HH:MM.`;
  }
  if (!Array.isArray(item.schedule_days)) {
    return `Hari jadwal ${item.id} tidak valid.`;
  }
  const days = normalizeScheduleDays(item.schedule_days);
  if (item.schedule_enabled && days.length === 0) {
    return `Pilih minimal satu hari untuk ${item.id}.`;
  }
  if (!isNumberInRange(item.base_target_liter, 0.1, 10000)) {
    return `Target ${item.id} harus antara 0.1 dan 10000 liter.`;
  }
  if (item.execution_mode !== "berurutan" && item.execution_mode !== "paralel") {
    return `Mode eksekusi ${item.id} tidak valid.`;
  }
  if (!isIntInRange(item.staggered_open_delay_seconds, 0, 60)) {
    return `Jeda buka ${item.id} harus 0-60 detik.`;
  }
  if (
    item.max_solenoid_open !== null &&
    !isIntInRange(item.max_solenoid_open, 1, 100)
  ) {
    return `Maks solenoid ${item.id} harus 1-100 atau kosong.`;
  }
  if (!isIntInRange(item.timeout_per_plant_minutes, 1, 1440)) {
    return `Timeout ${item.id} harus 1-1440 menit.`;
  }
  if (typeof item.compensation_enabled !== "boolean") {
    return `Nilai kompensasi ${item.id} tidak valid.`;
  }
  if (!isNumberInRange(item.max_compensation_pct, 0, 100)) {
    return `Maks kompensasi ${item.id} harus 0-100%.`;
  }
  if (
    item.daily_limit_liter !== null &&
    !isNumberInRange(item.daily_limit_liter, 0, 100000)
  ) {
    return `Batas harian ${item.id} tidak valid.`;
  }
  if (!isIntInRange(item.missed_tolerance_minutes, 0, 240)) {
    return `Toleransi terlewat ${item.id} harus 0-240 menit.`;
  }
  return null;
}

export async function PUT(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { devices?: ScheduleItemBody[] };
  try {
    body = (await request.json()) as { devices?: ScheduleItemBody[] };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!Array.isArray(body.devices) || body.devices.length === 0) {
    return NextResponse.json(
      { error: "Tidak ada jadwal petak yang dikirim." },
      { status: 400 }
    );
  }
  if (body.devices.length > 200) {
    return NextResponse.json(
      { error: "Terlalu banyak petak dalam satu permintaan." },
      { status: 400 }
    );
  }

  for (const item of body.devices) {
    const message = validateItem(item);
    if (message) {
      return NextResponse.json({ error: message }, { status: 400 });
    }
  }

  const admin = createAdminClient();

  const results = await Promise.all(
    body.devices.map(async (item) => {
      const { data, error } = await admin
        .from("devices")
        .update({
          schedule_enabled: item.schedule_enabled,
          control_mode: item.schedule_enabled ? "auto" : "manual",
          schedule_time: item.schedule_time,
          schedule_days: normalizeScheduleDays(item.schedule_days),
          base_target_liter: item.base_target_liter,
          execution_mode: item.execution_mode,
          staggered_open_delay_seconds: item.staggered_open_delay_seconds,
          max_solenoid_open: item.max_solenoid_open,
          timeout_per_plant_minutes: item.timeout_per_plant_minutes,
          compensation_enabled: item.compensation_enabled,
          max_compensation_pct: item.max_compensation_pct,
          daily_limit_liter: item.daily_limit_liter,
          missed_tolerance_minutes: item.missed_tolerance_minutes,
        })
        .eq("id", item.id)
        .select("*")
        .maybeSingle<Device>();

      return { id: item.id, device: data, error };
    })
  );

  const failed = results.filter((result) => result.error || !result.device);
  if (failed.length > 0) {
    return NextResponse.json(
      {
        error: `Gagal menyimpan jadwal untuk: ${failed
          .map((result) => result.id)
          .join(", ")}`,
      },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    devices: results.map((result) => result.device),
  });
}
