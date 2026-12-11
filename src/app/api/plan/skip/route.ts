import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { DEVICE_ID_REGEX, type Device } from "@/lib/types";
import {
  ensureDailyPlan,
  skipTodayPlan,
  toPlanPayload,
} from "@/lib/irrigation/plan-service";

interface SkipBody {
  deviceId?: string;
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: SkipBody;
  try {
    body = (await request.json()) as SkipBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const deviceId =
    typeof body.deviceId === "string" ? body.deviceId.trim() : "";

  if (!DEVICE_ID_REGEX.test(deviceId)) {
    return NextResponse.json({ error: "Invalid deviceId" }, { status: 400 });
  }

  const admin = createAdminClient();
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

  try {
    const device = deviceRaw as Device;
    const now = new Date();
    const ensured = await ensureDailyPlan(admin, device, now);

    if (!ensured) {
      return NextResponse.json(
        { error: "Tidak ada plan otomatis aktif untuk petak ini hari ini." },
        { status: 409 }
      );
    }

    const skipped = await skipTodayPlan(admin, device, now);
    if (!skipped) {
      return NextResponse.json(
        { error: "Plan hari ini sudah selesai dan tidak bisa dilewati." },
        { status: 409 }
      );
    }

    return NextResponse.json({ ok: true, plan: toPlanPayload(skipped, device) });
  } catch (error) {
    console.error("[plan/skip] error:", error);
    return NextResponse.json(
      { error: "Failed to skip plan" },
      { status: 500 }
    );
  }
}
