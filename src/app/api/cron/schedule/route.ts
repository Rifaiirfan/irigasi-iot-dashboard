/**
 * Cron job: Run every minute to trigger scheduled irrigation.
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

interface Device {
  id: string;
  schedule_enabled: boolean;
  schedule_time: string;
  schedule_days: number[];
  base_target_liter: number;
  last_seen_at: string | null;
  include_pump?: boolean;  // optional field for pump control in schedules
}

export async function GET() {
  const admin = createAdminClient();
  
  const { data: devices, error: devicesError } = await admin
    .from("devices")
    .select("id, schedule_enabled, schedule_time, schedule_days, base_target_liter, last_seen_at, include_pump")
    .eq("schedule_enabled", true);

  if (devicesError) {
    console.error("Error fetching devices:", devicesError);
    return NextResponse.json({ error: "Database error" }, { status: 500 });
  }

  const now = new Date();
  // WIB = UTC+7, calculate WIB time from UTC
  const wibDate = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  
  const currentHours = wibDate.getUTCHours();
  const currentMinutes = wibDate.getUTCMinutes();
  // Day: Sunday=0, Monday=1, ...Saturday=6 -> convert to 1-7
  const utcWeekday = wibDate.getUTCDay();
  const currentWeekday = utcWeekday === 0 ? 7 : utcWeekday;
  
  console.log(`[${new Date().toISOString()}] Checking schedules for WIB ${currentHours}:${String(currentMinutes).padStart(2, '0')}`);
  console.log(`Devices found: ${devices?.length ?? 0}`, devices);
  
  const triggered: string[] = [];
  
  for (const device of (devices ?? []) as Device[]) {
    const [hh, mm] = (device.schedule_time ?? "").split(":").map(Number);
    if (!Number.isFinite(hh) || !Number.isFinite(mm)) {
      console.log(`  SKIP: invalid schedule_time for ${device.id}`);
      continue;
    }

    const slotMinutes = currentHours * 60 + currentMinutes;
    const deviceMinutes = hh * 60 + mm;
    // Hanya picu saat tepat di menit jadwal atau maks 2 menit setelahnya (tidak sebelum jadwal).
    const diffMinutes = (slotMinutes - deviceMinutes + 1440) % 1440;
    const wrappedMidnight = slotMinutes < deviceMinutes;
    const checkWeekday = wrappedMidnight
      ? currentWeekday === 1
        ? 7
        : currentWeekday - 1
      : currentWeekday;

    console.log(
      `Checking device ${device.id}: schedule=${device.schedule_time}, diff=${diffMinutes}m, weekday=${checkWeekday} in [${device.schedule_days.join(",")}]`
    );

    if (!device.schedule_days.includes(checkWeekday)) {
      console.log(`  SKIP: wrong weekday`);
      continue;
    }
    if (diffMinutes > 2) {
      console.log(`  SKIP: not in 0..2 min window (${diffMinutes}m)`);
      continue;
    }

    const lastSeen = device.last_seen_at
      ? new Date(device.last_seen_at).getTime()
      : 0;
    const isOnline = now.getTime() - lastSeen < 90_000;
    if (!isOnline) {
      console.log(`  SKIP: device offline`);
      continue;
    }

    const { data: pendingList, error: pendingErr } = await admin
      .from("commands")
      .select("id")
      .eq("device_id", device.id)
      .eq("status", "pending")
      .limit(1);

    if (pendingErr || (pendingList && pendingList.length > 0)) {
      console.log(`  SKIP: pending command exists or query error`, pendingErr);
      continue;
    }

    // Cegah double-trigger dalam jendela toleransi 0..2 menit setelah ESP32 mengambil command (status -> sent)
    const fiveMinAgo = new Date(now.getTime() - 5 * 60 * 1000).toISOString();
    const { data: recentList, error: recentErr } = await admin
      .from("commands")
      .select("id")
      .eq("device_id", device.id)
      .is("created_by", null)
      .in("action", ["open", "open_with_pump"])
      .gte("created_at", fiveMinAgo)
      .limit(1);

    if (recentErr || (recentList && recentList.length > 0)) {
      console.log(`  SKIP: already triggered by cron recently`, recentErr);
      continue;
    }

    const action = device.include_pump !== false ? "open_with_pump" : "open";
    const { error: insertErr } = await admin.from("commands").insert({
      device_id: device.id,
      action,
      target_liter: device.base_target_liter,
      status: "pending",
      created_by: null,
    });

    if (insertErr) {
      console.error(`Error creating command for ${device.id}:`, insertErr);
    } else {
      const actionName =
        action === "open_with_pump" ? "Buka valve + pompa" : "Buka valve";
      console.log(`Triggered: ${device.id} -> ${actionName}`);
      triggered.push(device.id);
    }
  }
  
  return NextResponse.json({
    ok: true,
    triggered,
    triggeredCount: triggered.length,
    timestamp: new Date().toISOString(),
  });
}

export async function POST() {
  return GET();
}