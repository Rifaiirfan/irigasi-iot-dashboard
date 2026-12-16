import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Device } from "@/lib/types";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();

  // Query devices
  const { data: devicesData, error: devicesError } = await admin
    .from("devices")
    .select("*")
    .order("id", { ascending: true });

  const devices = (devicesData ?? []) as Device[];

  // Query latest pending commands for each device (status = pending)
  const { data: pendingCommands, error: pendingError } = await admin
    .from("commands")
    .select("device_id, action, created_at")
    .eq("status", "pending")
    .order("created_at", { ascending: false });

  // Build map of device_id -> pending command action
  const pendingMap = new Map<string, string>();
  if (pendingCommands) {
    for (const cmd of pendingCommands) {
      if (!pendingMap.has(cmd.device_id)) {
        pendingMap.set(cmd.device_id, cmd.action as "open" | "stop");
      }
    }
  }

  // Attach pending command info to devices
  const devicesWithPending: Device[] = devices.map(d => ({
    ...d,
    pending_command: pendingMap.get(d.id) ?? null,
    pending_command_created_at: pendingMap.get(d.id) 
      ? pendingCommands?.find(c => c.device_id === d.id)?.created_at 
      : null,
  }));

  const [sessionsRes, readingsRes, alertsRes] = await Promise.all([
    admin
      .from("sessions")
      .select("*")
      .order("started_at", { ascending: false })
      .limit(20),
    admin
      .from("readings")
      .select("*")
      .order("recorded_at", { ascending: false })
      .limit(60),
    admin
      .from("alerts")
      .select("*")
      .eq("acknowledged", false)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  if (devicesError || sessionsRes.error || readingsRes.error || alertsRes.error) {
    return NextResponse.json(
      { error: "Failed to load dashboard data" },
      { status: 500 }
    );
  }

  return NextResponse.json({
    devices: devicesWithPending,
    sessions: sessionsRes.data ?? [],
    readings: (readingsRes.data ?? []).reverse(),
    alerts: alertsRes.data ?? [],
  });
}
