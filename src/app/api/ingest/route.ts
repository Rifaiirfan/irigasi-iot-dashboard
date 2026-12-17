import { NextResponse } from "next/server";
import { verifyDeviceApiKey } from "@/lib/auth/device-api-key";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  DEVICE_ID_REGEX,
  UUID_REGEX,
  type IrrigationSession,
} from "@/lib/types";
import { computeDeviationPct } from "@/lib/session-helpers";
import { getWibDateString } from "@/lib/irrigation/time";

type IngestEvent = "telemetry" | "session_start" | "session_end";

interface IngestBody {
  deviceId: string;
  event?: IngestEvent;
  valveOpen: boolean;
  flowLpm: number;
  sessionLiter: number;
  targetLiter?: number;
  stopReason?: string;
  sessionId?: string;
}

const FLOW_WHILE_CLOSED_LPM = 0.5;
const FLOW_ALERT_BUCKET_MS = 10 * 60_000;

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
  const rawSessionId =
    typeof body.sessionId === "string" ? body.sessionId.trim() : "";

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
  if (rawSessionId && !UUID_REGEX.test(rawSessionId)) {
    return NextResponse.json({ error: "Invalid sessionId" }, { status: 400 });
  }

  const sanitizedStopReason =
    typeof stopReason === "string" ? stopReason.trim().slice(0, 64) : null;

  const admin = createAdminClient();
  const now = new Date();
  const nowIso = now.toISOString();
  const incomingSessionId = rawSessionId || null;

  // Update status perangkat tanpa menimpa nama petak / target yang sudah
  // dikustomisasi pengguna.
  const updatePayload: Record<string, unknown> = {
    is_valve_open: valveOpen,
    last_flow_lpm: flowLpm,
    last_session_liter: sessionLiter,
    last_seen_at: nowIso,
  };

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
    // Perangkat baru: daftarkan otomatis dengan nama default = deviceId.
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

  // Aliran terdeteksi padahal valve tertutup.
  if (!valveOpen && flowLpm > FLOW_WHILE_CLOSED_LPM) {
    const bucket = Math.floor(now.getTime() / FLOW_ALERT_BUCKET_MS);
    await admin.from("alerts").insert({
      device_id: deviceId,
      type: "flow_while_closed",
      severity: "warning",
      message: `Aliran ${flowLpm.toFixed(2)} L/menit terdeteksi saat valve tertutup.`,
      dedupe_key: `flow_closed:${deviceId}:${bucket}`,
      acknowledged: false,
      created_at: nowIso,
    });
  }

  let sessionId: string | null = incomingSessionId;
  let duplicateEnd = false;

  if (incomingSessionId) {
    const { data: existingRaw } = await admin
      .from("sessions")
      .select("*")
      .eq("id", incomingSessionId)
      .maybeSingle();

    const existing = (existingRaw as IrrigationSession | null) ?? null;

    if (!existing) {
      if (event === "session_start") {
        // Tutup sesi aktif lama yang menggantung (mis. reboot sebelum session_end)
        await admin
          .from("sessions")
          .update({
            status: "completed",
            ended_at: nowIso,
            stop_reason: "DIGANTI_SESI_BARU",
          })
          .eq("device_id", deviceId)
          .eq("status", "active");
      }

      // Sesi belum ada di database (mis. session_start gagal terkirim karena
      // jaringan putus lalu event berikutnya masuk lewat antrean NVS).
      const finalTarget = targetLiter ?? 2.0;
      const { error: createErr } = await admin.from("sessions").insert({
        id: incomingSessionId,
        device_id: deviceId,
        started_at: nowIso,
        ended_at: event === "session_end" ? nowIso : null,
        target_liter: finalTarget,
        actual_liter: sessionLiter,
        stop_reason:
          event === "session_end" ? (sanitizedStopReason ?? "SELESAI") : null,
        status: event === "session_end" ? "completed" : "active",
        wib_date: getWibDateString(now),
        source: "manual",
        deviation_pct:
          event === "session_end"
            ? computeDeviationPct(sessionLiter, finalTarget)
            : null,
      });

      if (createErr) {
        return NextResponse.json(
          { error: "Database error creating session" },
          { status: 500 }
        );
      }
    } else if (existing.status === "completed") {
      // Retry session_end untuk sesi yang sudah selesai: idempoten.
      if (event === "session_end") {
        duplicateEnd = true;
      }
    } else if (event === "session_end") {
      const finalTarget = targetLiter ?? existing.target_liter;
      const { data: ended } = await admin
        .from("sessions")
        .update({
          status: "completed",
          ended_at: nowIso,
          actual_liter: sessionLiter,
          target_liter: finalTarget,
          stop_reason: sanitizedStopReason ?? "SELESAI",
          deviation_pct: computeDeviationPct(sessionLiter, finalTarget),
        })
        .eq("id", incomingSessionId)
        .eq("status", "active")
        .select("id")
        .single();

      if (ended) {
        // Update device statistik sesi selesai
        await admin
          .from("devices")
          .update({
            last_session_liter: sessionLiter,
          })
          .eq("id", deviceId);
      }
    } else if (existing.status === "active") {
      const patch: Record<string, unknown> = {
        actual_liter: Math.max(existing.actual_liter, sessionLiter),
      };
      if (targetLiter !== undefined) patch.target_liter = targetLiter;
      await admin.from("sessions").update(patch).eq("id", incomingSessionId);
    }
  } else {
    // Jalur firmware tanpa sessionId (sesi manual dari dashboard / serial).
    // Cari sesi aktif yang sudah ada supaya telemetri berkala tidak
    // membuat baris sesi baru setiap 30 detik.
    const { data: activeRaw } = await admin
      .from("sessions")
      .select("id, target_liter, actual_liter, status")
      .eq("device_id", deviceId)
      .eq("status", "active")
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const activeSession = activeRaw as {
      id: string;
      target_liter: number;
      actual_liter: number;
      status: string;
    } | null;

    if (event === "session_start") {
      if (activeSession) {
        // Sesi lama belum ditutup (mis. perangkat reboot): tutup agar tidak
        // menggantung selamanya.
        await admin
          .from("sessions")
          .update({
            status: "completed",
            ended_at: nowIso,
            stop_reason: "DIGANTI_SESI_BARU",
            deviation_pct: computeDeviationPct(
              activeSession.actual_liter ?? 0,
              activeSession.target_liter
            ),
          })
          .eq("id", activeSession.id);
      }

      const { data: created, error: createErr } = await admin
        .from("sessions")
        .insert({
          device_id: deviceId,
          started_at: nowIso,
          target_liter: targetLiter ?? 2.0,
          actual_liter: sessionLiter,
          status: "active",
          wib_date: getWibDateString(now),
          source: "manual",
        })
        .select("id")
        .single();

      if (createErr) {
        return NextResponse.json(
          { error: "Database error creating session" },
          { status: 500 }
        );
      }
      sessionId = (created as { id: string }).id;
    } else if (event === "session_end") {
      if (activeSession) {
        const finalTarget = targetLiter ?? activeSession.target_liter;
        const { error: endErr } = await admin
          .from("sessions")
          .update({
            status: "completed",
            ended_at: nowIso,
            actual_liter: sessionLiter,
            target_liter: finalTarget,
            stop_reason: sanitizedStopReason ?? "SELESAI",
            deviation_pct: computeDeviationPct(sessionLiter, finalTarget),
          })
          .eq("id", activeSession.id)
          .eq("status", "active");

        if (endErr) {
          return NextResponse.json(
            { error: "Database error completing session" },
            { status: 500 }
          );
        }
        sessionId = activeSession.id;
      } else {
        // Tidak ada sesi aktif (mis. session_start gagal terkirim).
        const finalTarget = targetLiter ?? 2.0;
        const { data: created, error: createErr } = await admin
          .from("sessions")
          .insert({
            device_id: deviceId,
            started_at: nowIso,
            ended_at: nowIso,
            target_liter: finalTarget,
            actual_liter: sessionLiter,
            stop_reason: sanitizedStopReason ?? "SELESAI",
            status: "completed",
            wib_date: getWibDateString(now),
            source: "manual",
            deviation_pct: computeDeviationPct(sessionLiter, finalTarget),
          })
          .select("id")
          .single();

        if (createErr) {
          return NextResponse.json(
            { error: "Database error creating session" },
            { status: 500 }
          );
        }
        sessionId = (created as { id: string }).id;
      }

      await admin
        .from("devices")
        .update({ last_session_liter: sessionLiter })
        .eq("id", deviceId);
    } else if (activeSession && valveOpen) {
      const patch: Record<string, unknown> = {
        actual_liter: Math.max(activeSession.actual_liter ?? 0, sessionLiter),
      };
      if (targetLiter !== undefined) patch.target_liter = targetLiter;
      await admin.from("sessions").update(patch).eq("id", activeSession.id);
      sessionId = activeSession.id;
    } else if (activeSession && !valveOpen) {
      // ESP32 mengirim telemetri idle setelah reboot / kehilangan session_end:
      // jangan timpa target_liter dengan default boot (2 L); tutup sesi menggantung.
      await admin
        .from("sessions")
        .update({
          status: "completed",
          ended_at: nowIso,
          stop_reason: "TERPUTUS_REBOOT",
          deviation_pct: computeDeviationPct(
            activeSession.actual_liter ?? 0,
            activeSession.target_liter
          ),
        })
        .eq("id", activeSession.id)
        .eq("status", "active");
      sessionId = null;
    } else if (valveOpen) {
      // Telemetri tanpa sesi aktif saat valve terbuka (mis. firmware lama):
      // buat sesi berjalan. Saat valve tertutup, sessionLiter adalah sisa
      // sesi sebelumnya sehingga tidak boleh membuat sesi baru.
      const { data: created } = await admin
        .from("sessions")
        .insert({
          device_id: deviceId,
          started_at: nowIso,
          target_liter: targetLiter ?? 2.0,
          actual_liter: sessionLiter,
          status: "active",
          wib_date: getWibDateString(now),
          source: "manual",
        })
        .select("id")
        .single();
      sessionId = (created as { id: string } | null)?.id ?? null;
    } else {
      sessionId = null;
    }
  }

  // Retry session_end yang sudah selesai tidak perlu menambah reading baru.
  if (duplicateEnd) {
    return NextResponse.json({ ok: true, sessionId, duplicate: true });
  }

  // Valve berhenti karena tidak ada aliran (pengaman lokal firmware).
  if (event === "session_end" && sanitizedStopReason === "TIDAK_ADA_ALIRAN") {
    await admin.from("alerts").insert({
      device_id: deviceId,
      session_id: sessionId,
      type: "no_flow",
      severity: "warning",
      message: `Sesi berhenti karena tidak ada aliran setelah ${sessionLiter.toFixed(2)} L.`,
      dedupe_key: `no_flow:${sessionId ?? `${deviceId}:${now.getTime()}`}`,
      acknowledged: false,
      created_at: nowIso,
    });
  }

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