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

  const [devicesRes, sessionsRes, readingsRes, alertsRes] = await Promise.all([
    admin.from("devices").select("*").order("id", { ascending: true }),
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

  if (devicesRes.error || sessionsRes.error || readingsRes.error || alertsRes.error) {
    return NextResponse.json(
      { error: "Failed to load dashboard data" },
      { status: 500 }
    );
  }

  const devices = (devicesRes.data ?? []) as Device[];

  return NextResponse.json({
    devices,
    sessions: sessionsRes.data ?? [],
    readings: (readingsRes.data ?? []).reverse(),
    alerts: alertsRes.data ?? [],
  });
}
