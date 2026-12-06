import { NextResponse } from "next/server";
import { verifyDeviceApiKey } from "@/lib/auth/device-api-key";
import { createAdminClient } from "@/lib/supabase/admin";
import { DEVICE_ID_REGEX } from "@/lib/types";

type IngestEvent = "telemetry" | "session_start" | "session_end";

interface IngestBody {
  deviceId: string;
  event?: IngestEvent;
  valveOpen: boolean;
  flowLpm: number;
  sessionLiter: number;
  targetLiter?: number;
  stopReason?: string;
}

function isNonNegativeFinite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export async function POST(request: Request) {
  if (!verifyDeviceApiKey(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: Partial<IngestBody>;
  try {
    body = (await request.json()) as Partial<IngestBody>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { deviceId, valveOpen, flowLpm, sessionLiter, targetLiter, stopReason } =
    body;
  const event: IngestEvent = body.event ?? "telemetry";

  if (typeof deviceId !== "string" || !DEVICE_ID_REGEX.test(deviceId)) {
    return NextResponse.json({ error: "Invalid deviceId" }, { status: 400 });
  }
  if (!["telemetry", "session_start", "session_end"].includes(event)) {
    return NextResponse.json({ error: "Invalid event" }, { status: 400 });
  }
  if (typeof valveOpen !== "boolean") {
    return NextResponse.json(
      { error: "valveOpen must be boolean" },
      { status: 400 }
    );
  }
  if (!isNonNegativeFinite(flowLpm) || !isNonNegativeFinite(sessionLiter)) {
    return NextResponse.json(
      { error: "flowLpm and sessionLiter must be non-negative numbers" },
      { status: 400 }
    );
  }
  if (
    targetLiter !== undefined &&
    (typeof targetLiter !== "number" ||
      !Number.isFinite(targetLiter) ||
      targetLiter <= 0 ||
      targetLiter > 10000)
  ) {
    return NextResponse.json(
      { error: "targetLiter must be between 0 and 10000" },
      { status: 400 }
    );
  }

  const sanitizedStopReason =
    typeof stopReason === "string" ? stopReason.trim().slice(0, 64) : null;

  const admin = createAdminClient();
  const nowIso = new Date().toISOString();

  // Pastikan row device ada tanpa menimpa nama petak yang sudah dikustomisasi
  const updatePayload: Record<string, unknown> = {
    is_valve_open: valveOpen,
    last_flow_lpm: flowLpm,
    last_session_liter: sessionLiter,
    last_seen_at: nowIso,
  };
  // Ponytail: targetLiter dari ingest ESP32 tidak boleh menimpa last_target_liter di tabel devices
  // karena last_target_liter adalah master setting dari web.
  // Kita hanya simpan targetLiter ke tabel sessions jika ada.

  const { data: updatedDevices, error: updateDeviceErr } = await admin
    .from("devices")
    .update(updatePayload)
    .eq("id", deviceId)
    .select("id");

  if (updateDeviceErr) {
    return NextResponse.json(
      { error: "Database error updating device" },
      { status: 500 }
    );
  }

  if (!updatedDevices || updatedDevices.length === 0) {
    const { error: insertDeviceErr } = await admin.from("devices").insert({
      id: deviceId,
      name: deviceId,
      is_valve_open: valveOpen,
      last_flow_lpm: flowLpm,
      last_session_liter: sessionLiter,
      last_target_liter: targetLiter ?? 2.0,
      last_seen_at: nowIso,
    });

    if (insertDeviceErr) {
      return NextResponse.json(
        { error: "Database error registering device" },
        { status: 500 }
      );
    }
  }

  // Kelola sesi aktif
  const { data: activeSession } = await admin
    .from("sessions")
    .select("id, target_liter")
    .eq("device_id", deviceId)
    .eq("status", "active")
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  let sessionId: string | null = activeSession?.id ?? null;

  if (event === "session_start") {
    if (activeSession) {
      await admin
        .from("sessions")
        .update({
          status: "completed",
          ended_at: nowIso,
          stop_reason: "DIGANTI_SESI_BARU",
        })
        .eq("id", activeSession.id);
    }

    const { data: newSession, error: newSessionErr } = await admin
      .from("sessions")
      .insert({
        device_id: deviceId,
        started_at: nowIso,
        target_liter: targetLiter ?? 2.0,
        actual_liter: sessionLiter,
        status: "active",
      })
      .select("id")
      .single();

    if (newSessionErr) {
      return NextResponse.json(
        { error: "Database error creating session" },
        { status: 500 }
      );
    }
    sessionId = newSession.id;
  } else if (event === "session_end") {
    if (activeSession) {
      await admin
        .from("sessions")
        .update({
          status: "completed",
          ended_at: nowIso,
          actual_liter: sessionLiter,
          target_liter: targetLiter ?? activeSession.target_liter,
          stop_reason: sanitizedStopReason ?? "SELESAI",
        })
        .eq("id", activeSession.id);
      sessionId = activeSession.id;
    } else {
      const { data: completedSession } = await admin
        .from("sessions")
        .insert({
          device_id: deviceId,
          started_at: nowIso,
          ended_at: nowIso,
          target_liter: targetLiter ?? 2.0,
          actual_liter: sessionLiter,
          stop_reason: sanitizedStopReason ?? "SELESAI",
          status: "completed",
        })
        .select("id")
        .single();
      sessionId = completedSession?.id ?? null;
    }
  } else if (activeSession) {
    const sessionUpdate: Record<string, unknown> = {
      actual_liter: sessionLiter,
    };
    if (targetLiter !== undefined) {
      sessionUpdate.target_liter = targetLiter;
    }
    await admin
      .from("sessions")
      .update(sessionUpdate)
      .eq("id", activeSession.id);
  }

  // Simpan log pembacaan
  const { error: readingErr } = await admin.from("readings").insert({
    device_id: deviceId,
    session_id: sessionId,
    flow_lpm: flowLpm,
    session_liter: sessionLiter,
    valve_open: valveOpen,
    recorded_at: nowIso,
  });

  if (readingErr) {
    return NextResponse.json(
      { error: "Database error saving reading" },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, sessionId });
}
