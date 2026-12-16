/**
 * Cron job: Run every minute to trigger scheduled irrigation.
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

const WIB_TIMEZONE = "Asia/Jakarta";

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
  const wibNow = new Date(now.toLocaleString("en-US", { timeZone: WIB_TIMEZONE }));
  
  const currentHours = wibNow.getHours();
  const currentMinutes = wibNow.getMinutes();
  const currentWeekday = wibNow.getDay() === 0 ? 7 : wibNow.getDay();
  
  console.log(`[${new Date().toISOString()}] Checking schedules for WIB ${currentHours}:${String(currentMinutes).padStart(2, '0')}`);
  console.log(`Current WIB time: ${currentHours}:${String(currentMinutes).padStart(2, '0')}:${String(wibNow.getSeconds()).padStart(2, '0')}`);
  console.log(`Weekday: ${currentWeekday}`);
  console.log(`Devices found: ${devices?.length ?? 0}`, devices);
  
  const triggered: string[] = [];
  
  for (const device of (devices ?? []) as Device[]) {
    const slotMinutes = currentHours * 60 + currentMinutes;
    const deviceMinutes = parseInt(device.schedule_time.split(":")[0]) * 60 + parseInt(device.schedule_time.split(":")[1]);
    
    console.log(`Checking device ${device.id}:`);
    console.log(`  schedule_time=${device.schedule_time}, deviceMinutes=${deviceMinutes}, slotMinutes=${slotMinutes}, diff=${Math.abs(deviceMinutes - slotMinutes)}`);
    console.log(`  schedule_days=${JSON.stringify(device.schedule_days)}, includes_weekday=${device.schedule_days.includes(currentWeekday)}`);
    console.log(`  Checking weekday match: ${currentWeekday} in [${device.schedule_days.join(',')}]`);
    
    if (!device.schedule_days.includes(currentWeekday)) { console.log(`  SKIP: wrong weekday`); continue; }
    // Trigger within 3 minutes of scheduled time to account for cron timing variance
    if (Math.abs(deviceMinutes - slotMinutes) > 2) { console.log(`  SKIP: time diff > 2 min (${Math.abs(deviceMinutes - slotMinutes)})`); continue; }
    
    // Skip online check for testing
    // const lastSeen = device.last_seen_at ? new Date(device.last_seen_at).getTime() : 0;
    // const isOnline = Date.now() - lastSeen < 90_000;
    // 
    // if (!isOnline) {
    //   console.log(`Device ${device.id} offline, skip`);
    //   continue;
    // }
    
    const { data: pending, error: pendingErr } = await admin
      .from("commands")
      .select("id")
      .eq("device_id", device.id)
      .eq("status", "pending")
      .maybeSingle();
    
    if (pending && !pendingErr) {
      console.log(`Device ${device.id} already has pending command`);
      continue;
    }
    
    const { error: insertErr } = await admin
      .from("commands")
      .insert({
        device_id: device.id,
        action: device.include_pump ? "open_with_pump" : "open",
        target_liter: device.base_target_liter,
        status: "pending",
        created_by: "schedule-cron",
      });
    
    if (insertErr) {
      console.error(`Error creating command for ${device.id}:`, insertErr);
    } else {
      const actionName = device.include_pump ? "Buka valve + pompa" : "Buka valve";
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