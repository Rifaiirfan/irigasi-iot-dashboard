import { NextResponse } from "next/server";
import { verifyDeviceApiKey } from "@/lib/auth/device-api-key";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { DEVICE_ID_REGEX, type Device } from "@/lib/types";

const LAST_SEEN_WRITE_INTERVAL_MS = 20_000;

export async function GET(request: Request) {
  if (!verifyDeviceApiKey(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const deviceId = searchParams.get("deviceId") ?? "";

  if (!DEVICE_ID_REGEX.test(deviceId)) {
    return NextResponse.json({ error: "Invalid deviceId" }, { status: 400 });
  }

  const admin = createAdminClient();
  const now = new Date();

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

  // Update last_seen maksimal tiap 20 detik agar tidak menulis tiap poll.
  const lastSeenMs = device.last_seen_at
    ? new Date(device.last_seen_at).getTime()
    : 0;
  if (now.getTime() - lastSeenMs >= LAST_SEEN_WRITE_INTERVAL_MS) {
    await admin
      .from("devices")
      .update({ last_seen_at: now.toISOString() })
      .eq("id", deviceId);
  }

  const { data: pendingCmd, error } = await admin
    .from("commands")
    .select("id, action, target_liter")
    .eq("device_id", deviceId)
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: "Database error fetching command" },
      { status: 500 }
    );
  }

  const response: Record<string, unknown> = {
    hasCommand: false,
    serverTime: now.toISOString(),
  };

  if (!pendingCmd) {
    return NextResponse.json(response);
  }

  const { error: markErr } = await admin
    .from("commands")
    .update({
      status: "sent",
      sent_at: now.toISOString(),
    })
    .eq("id", pendingCmd.id)
    .eq("status", "pending");

  if (markErr) {
    return NextResponse.json(
      { error: "Database error updating command" },
      { status: 500 }
    );
  }

  response.hasCommand = true;
  response.commandId = pendingCmd.id;
  response.action = pendingCmd.action;
  response.targetLiter = pendingCmd.target_liter;
  // Pakai ID perintah sebagai ID sesi agar ingest idempoten: retry
  // session_start/session_end tidak membuat sesi ganda di server.
  response.sessionId = pendingCmd.id;

  return NextResponse.json(response);
}

interface CreateCommandBody {
  deviceId?: string;
  action?: "open" | "stop" | "open_with_pump" | "stop_with_pump";
  targetLiter?: number;
  includesPump?: boolean;
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: CreateCommandBody;
  try {
    body = (await request.json()) as CreateCommandBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { deviceId, action, targetLiter } = body;

  if (typeof deviceId !== "string" || !DEVICE_ID_REGEX.test(deviceId)) {
    return NextResponse.json({ error: "Invalid deviceId" }, { status: 400 });
  }
  if (action !== "open" && action !== "stop" && action !== "open_with_pump" && action !== "stop_with_pump") {
    return NextResponse.json(
      { error: "action must be 'open', 'stop', 'open_with_pump', or 'stop_with_pump'" },
      { status: 400 }
    );
  }
  if (
    (action === "open" || action === "open_with_pump") &&
    (typeof targetLiter !== "number" ||
      !Number.isFinite(targetLiter) ||
      targetLiter <= 0 ||
      targetLiter > 10000)
  ) {
    return NextResponse.json(
      { error: "targetLiter must be a number between 0 and 10000" },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: device } = await admin
    .from("devices")
    .select("id, last_seen_at")
    .eq("id", deviceId)
    .maybeSingle();

  if (!device) {
    return NextResponse.json({ error: "Device not found" }, { status: 404 });
  }

  const isOnline =
    device.last_seen_at !== null &&
    Date.now() - new Date(device.last_seen_at).getTime() < 90_000;

  if ((action === "open" || action === "open_with_pump") && !isOnline) {
    return NextResponse.json(
      {
        error:
          "Perintah buka valve tidak bisa terkirim: ESP32 sedang Offline / mati.",
      },
      { status: 409 }
    );
  }

  // Batalkan perintah pending lama agar perintah terbaru (termasuk stop darurat) diprioritaskan
  await admin
    .from("commands")
    .update({ status: "cancelled" })
    .eq("device_id", deviceId)
    .eq("status", "pending");

  const { data: created, error: insertErr } = await admin
    .from("commands")
    .insert({
      device_id: deviceId,
      action,
      target_liter: (action === "open" || action === "open_with_pump") ? targetLiter : null,
      status: "pending",
      created_by: user.id,
    })
    .select("id, device_id, action, target_liter, status, created_at")
    .single();

  if (insertErr) {
    return NextResponse.json(
      { error: "Database error creating command" },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, command: created }, { status: 201 });
}
