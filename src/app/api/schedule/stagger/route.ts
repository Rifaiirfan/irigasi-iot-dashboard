import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Device } from "@/lib/types";
import {
  hasActiveSession,
  supersedeTodayPlan,
} from "@/lib/irrigation/plan-service";
import { addMinutesToTime, timeToMinutes } from "@/lib/irrigation/time";

interface StaggerBody {
  staggerMinutes?: number;
}

const DEFAULT_STAGGER_MINUTES = 15;

/**
 * Ratakan jadwal petak otomatis: mulai dari jam paling awal, lalu beri
 * jarak `staggerMinutes` antar petak sesuai urutan ID.
 *
 * Hanya petak dengan mode otomatis + jadwal aktif yang diubah. Plan hari
 * ini ikut di-supersede agar dibangun ulang dengan jam baru pada poll
 * berikutnya (kecuali sedang ada sesi berjalan).
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: StaggerBody;
  try {
    body = (await request.json()) as StaggerBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const staggerMinutes =
    typeof body.staggerMinutes === "number" &&
    Number.isFinite(body.staggerMinutes) &&
    body.staggerMinutes >= 0 &&
    body.staggerMinutes <= 1440
      ? Math.round(body.staggerMinutes)
      : DEFAULT_STAGGER_MINUTES;

  const admin = createAdminClient();
  const { data: devicesRaw, error } = await admin
    .from("devices")
    .select("*")
    .order("id", { ascending: true });

  if (error) {
    return NextResponse.json(
      { error: "Gagal membaca daftar petak." },
      { status: 500 }
    );
  }

  const eligible = ((devicesRaw ?? []) as Device[])
    .filter(
      (device) => device.control_mode === "auto" && device.schedule_enabled
    )
    .sort((a, b) => {
      const timeA = timeToMinutes(a.schedule_time) ?? 0;
      const timeB = timeToMinutes(b.schedule_time) ?? 0;
      return timeA - timeB || a.id.localeCompare(b.id);
    });

  if (eligible.length < 2) {
    return NextResponse.json(
      {
        error:
          "Aktifkan mode otomatis + jadwal pada minimal 2 petak sebelum meratakan jadwal.",
      },
      { status: 409 }
    );
  }

  const firstMinutes = timeToMinutes(eligible[0].schedule_time);
  if (firstMinutes === null) {
    return NextResponse.json(
      { error: "Jam jadwal petak tidak valid." },
      { status: 400 }
    );
  }

  const anchorMinutes = firstMinutes;
  const anchorTime = `${String(Math.floor(anchorMinutes / 60)).padStart(
    2,
    "0"
  )}:${String(anchorMinutes % 60).padStart(2, "0")}`;

  const updated: Device[] = [];

  for (let index = 0; index < eligible.length; index++) {
    const device = eligible[index];
    const nextTime = addMinutesToTime(anchorTime, index * staggerMinutes);

    const { data, error: updateErr } = await admin
      .from("devices")
      .update({
        schedule_time: nextTime,
        stagger_minutes: staggerMinutes,
      })
      .eq("id", device.id)
      .select("*")
      .single();

    if (updateErr) {
      return NextResponse.json(
        { error: `Gagal memperbarui jadwal ${device.id}.` },
        { status: 500 }
      );
    }

    updated.push(data as Device);

    const running = await hasActiveSession(admin, device.id);
    if (!running) {
      await supersedeTodayPlan(admin, device.id);
    }
  }

  return NextResponse.json({
    ok: true,
    anchorTime,
    staggerMinutes,
    devices: updated,
  });
}
