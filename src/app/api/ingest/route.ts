import { NextResponse } from "next/server";
import { verifyDeviceApiKey } from "@/lib/auth/device-api-key";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  DEVICE_ID_REGEX,
  UUID_REGEX,
  type Device,
  type IrrigationPlan,
  type IrrigationSession,
} from "@/lib/types";
import { getWibDateString } from "@/lib/irrigation/time";
import { computeDeviationPct } from "@/lib/irrigation/target";
import {
  finalizeCompletedSession,
  raiseAlert,
} from "@/lib/irrigation/plan-service";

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

  // Pastikan row device ada tanpa menimpa nama petak yang sudah dikustomisasi.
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
    .select("*");

  if (updateDeviceErr) {
    return NextResponse.json(
      { error: "Database error updating device" },
      { status: 500 }
    );
  }

  let device: Device;
  if (!updatedDevices || updatedDevices.length === 0) {
    const { data: inserted, error: insertDeviceErr } = await admin
      .from("devices")
      .insert({
        id: deviceId,
        name: deviceId,
        is_valve_open: valveOpen,
        last_flow_lpm: flowLpm,
        last_session_liter: sessionLiter,
        last_target_liter: targetLiter ?? 2.0,
        base_target_liter: targetLiter ?? 2.0,
        last_seen_at: nowIso,
      })
      .select("*")
      .single();

    if (insertDeviceErr) {
      return NextResponse.json(
        { error: "Database error registering device" },
        { status: 500 }
      );
    }
    device = inserted as Device;
  } else {
    device = updatedDevices[0] as Device;
  }

  // Aliran terdeteksi padahal valve tertutup.
  if (!valveOpen && flowLpm > FLOW_WHILE_CLOSED_LPM) {
    const bucket = Math.floor(now.getTime() / FLOW_ALERT_BUCKET_MS);
    await raiseAlert(admin, {
      deviceId,
      type: "flow_while_closed",
      severity: "warning",
      message: `Aliran ${flowLpm.toFixed(2)} L/menit terdeteksi saat valve tertutup.`,
      dedupeKey: `flow_closed:${deviceId}:${bucket}`,
    });
  }

  let sessionId: string | null = incomingSessionId;
  let duplicateEnd = false;

  if (incomingSessionId) {
    const { data: existingRaw, error: existingErr } = await admin
      .from("sessions")
      .select("*")
      .eq("id", incomingSessionId)
      .maybeSingle();

    if (existingErr) {
      return NextResponse.json(
        { error: "Database error reading session" },
        { status: 500 }
      );
    }

    const { data: planRaw } = await admin
      .from("irrigation_plans")
      .select("*")
      .eq("session_id", incomingSessionId)
      .maybeSingle();

    const plan = (planRaw as IrrigationPlan | null) ?? null;
    const existing = (existingRaw as IrrigationSession | null) ?? null;
    const sessionTarget =
      targetLiter ?? existing?.target_liter ?? plan?.target_liter ?? 2.0;
    const wibDate = plan?.plan_date ?? getWibDateString(now);

    const isSyntheticMissed =
      existing?.source === "auto_offline" &&
      existing.stop_reason === "TIDAK_TERLAKSANA";

    if (existing && isSyntheticMissed) {
      // Sesi sempat ditandai terlewat, tetapi ternyata perangkat menjalankan
      // plan secara offline lalu menyinkronkan hasilnya. Pulihkan sesi nyata.
      const baseUpdate: Record<string, unknown> = {
        source: "auto",
        plan_id: existing.plan_id ?? plan?.id ?? null,
        actual_liter: sessionLiter,
        base_liter: plan?.base_liter ?? existing.base_liter ?? null,
        deficit_liter: plan?.deficit_liter ?? existing.deficit_liter ?? null,
        compensation_liter:
          plan?.compensation_liter ?? existing.compensation_liter ?? null,
      };

      if (event === "session_end") {
        const { data: ended, error: endErr } = await admin
          .from("sessions")
          .update({
            ...baseUpdate,
            status: "completed",
            ended_at: nowIso,
            stop_reason: sanitizedStopReason ?? "SELESAI",
            deviation_pct: computeDeviationPct(
              sessionLiter,
              existing.target_liter
            ),
          })
          .eq("id", incomingSessionId)
          .select("*")
          .single();

        if (endErr) {
          return NextResponse.json(
            { error: "Database error completing session" },
            { status: 500 }
          );
        }

        await finalizeCompletedSession(
          admin,
          ended as IrrigationSession,
          device,
          sanitizedStopReason ?? "SELESAI"
        );

        // Alert "missed" tadi keliru: sesi ternyata terlaksana.
        await admin
          .from("alerts")
          .update({ acknowledged: true })
          .eq("device_id", deviceId)
          .eq("type", "missed_session")
          .eq("wib_date", existing.wib_date ?? wibDate);
      } else if (event === "session_start" || valveOpen) {
        await admin
          .from("sessions")
          .update({
            ...baseUpdate,
            status: "active",
            ended_at: null,
            stop_reason: null,
            deviation_pct: null,
          })
          .eq("id", incomingSessionId);
      } else {
        await admin
          .from("sessions")
          .update(baseUpdate)
          .eq("id", incomingSessionId);
      }
    } else if (existing) {
      if (event === "session_end") {
        if (existing.status === "completed") {
          duplicateEnd = true;
        } else {
          const { data: ended, error: endErr } = await admin
            .from("sessions")
            .update({
              status: "completed",
              ended_at: nowIso,
              actual_liter: sessionLiter,
              stop_reason: sanitizedStopReason ?? "SELESAI",
              deviation_pct: computeDeviationPct(
                sessionLiter,
                existing.target_liter
              ),
            })
            .eq("id", incomingSessionId)
            .eq("status", "active")
            .select("*")
            .single();

          if (endErr) {
            return NextResponse.json(
              { error: "Database error completing session" },
              { status: 500 }
            );
          }

          await finalizeCompletedSession(
            admin,
            ended as IrrigationSession,
            device,
            sanitizedStopReason ?? "SELESAI"
          );
        }
      } else if (existing.status === "active") {
        await admin
          .from("sessions")
          .update({
            actual_liter: Math.max(existing.actual_liter, sessionLiter),
          })
          .eq("id", incomingSessionId);
      }
    } else {
      const shouldCreate =
        event === "session_start" ||
        event === "session_end" ||
        valveOpen ||
        sessionLiter > 0;

      if (!shouldCreate) {
        // Telemetri idle: jangan buat sesi, jangan kaitkan reading ke sesi.
        sessionId = null;
      } else {
        const insertRow = {
          id: incomingSessionId,
          device_id: deviceId,
          plan_id: plan?.id ?? null,
          started_at: nowIso,
          ended_at: event === "session_end" ? nowIso : null,
          target_liter: sessionTarget,
          actual_liter: sessionLiter,
          stop_reason:
            event === "session_end" ? (sanitizedStopReason ?? "SELESAI") : null,
          status: event === "session_end" ? "completed" : "active",
          wib_date: wibDate,
          source: plan ? "auto" : "manual",
          base_liter: plan?.base_liter ?? null,
          deficit_liter: plan?.deficit_liter ?? null,
          compensation_liter: plan?.compensation_liter ?? null,
          deviation_pct:
            event === "session_end"
              ? computeDeviationPct(sessionLiter, sessionTarget)
              : null,
        };

        const { data: upserted, error: upsertErr } = await admin
          .from("sessions")
          .upsert(insertRow, { onConflict: "id", ignoreDuplicates: true })
          .select("*")
          .maybeSingle();

        if (upsertErr) {
          return NextResponse.json(
            { error: "Database error creating session" },
            { status: 500 }
          );
        }

        if (event === "session_end") {
          if (upserted) {
            // Baru dibuat oleh request ini.
            await finalizeCompletedSession(
              admin,
              upserted as IrrigationSession,
              device,
              sanitizedStopReason ?? "SELESAI"
            );
          } else {
            const { data: reread } = await admin
              .from("sessions")
              .select("*")
              .eq("id", incomingSessionId)
              .maybeSingle();
            const created = (reread as IrrigationSession | null) ?? null;

            if (created?.status === "completed") {
              duplicateEnd = true;
            } else if (created) {
              const { data: ended } = await admin
                .from("sessions")
                .update({
                  status: "completed",
                  ended_at: nowIso,
                  actual_liter: sessionLiter,
                  stop_reason: sanitizedStopReason ?? "SELESAI",
                  deviation_pct: computeDeviationPct(
                    sessionLiter,
                    created.target_liter
                  ),
                })
                .eq("id", incomingSessionId)
                .eq("status", "active")
                .select("*")
                .single();

              if (ended) {
                await finalizeCompletedSession(
                  admin,
                  ended as IrrigationSession,
                  device,
                  sanitizedStopReason ?? "SELESAI"
                );
              }
            }
          }
        }
      }
    }
  } else {
    // ------------------------------------------------------------------
    // Jalur lama (firmware belum mengirim sessionId).
    // ------------------------------------------------------------------
    const { data: activeSession } = await admin
      .from("sessions")
      .select("id, target_liter, status")
      .eq("device_id", deviceId)
      .eq("status", "active")
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    sessionId = activeSession?.id ?? null;

    if (event === "session_start") {
      if (activeSession) {
        await admin
          .from("sessions")
          .update({
            status: "completed",
            ended_at: nowIso,
            stop_reason: "DIGANTI_SESI_BARU",
            deviation_pct: 0,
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
          wib_date: getWibDateString(now),
          source: "manual",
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
        const { data: ended, error: endErr } = await admin
          .from("sessions")
          .update({
            status: "completed",
            ended_at: nowIso,
            actual_liter: sessionLiter,
            target_liter: targetLiter ?? activeSession.target_liter,
            stop_reason: sanitizedStopReason ?? "SELESAI",
            deviation_pct: computeDeviationPct(
              sessionLiter,
              targetLiter ?? activeSession.target_liter
            ),
          })
          .eq("id", activeSession.id)
          .select("*")
          .single();

        if (endErr) {
          return NextResponse.json(
            { error: "Database error completing session" },
            { status: 500 }
          );
        }

        sessionId = activeSession.id;
        await finalizeCompletedSession(
          admin,
          ended as IrrigationSession,
          device,
          sanitizedStopReason ?? "SELESAI"
        );
      } else {
        const { data: completedSession, error: insertErr } = await admin
          .from("sessions")
          .insert({
            device_id: deviceId,
            started_at: nowIso,
            ended_at: nowIso,
            target_liter: targetLiter ?? 2.0,
            actual_liter: sessionLiter,
            stop_reason: sanitizedStopReason ?? "SELESAI",
            status: "completed",
            wib_date: getWibDateString(now),
            source: "manual",
            deviation_pct: computeDeviationPct(
              sessionLiter,
              targetLiter ?? 2.0
            ),
          })
          .select("*")
          .single();

        if (insertErr) {
          return NextResponse.json(
            { error: "Database error completing session" },
            { status: 500 }
          );
        }

        sessionId = completedSession?.id ?? null;
        if (completedSession) {
          await finalizeCompletedSession(
            admin,
            completedSession as IrrigationSession,
            device,
            sanitizedStopReason ?? "SELESAI"
          );
        }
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
  }

  // Retry session_end yang sudah selesai tidak perlu menambah reading baru.
  if (duplicateEnd) {
    return NextResponse.json({ ok: true, sessionId, duplicate: true });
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
