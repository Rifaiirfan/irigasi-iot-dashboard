import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Device } from "@/lib/types";
import { reconcileDevice } from "@/lib/irrigation/plan-service";
import { getWibDateString } from "@/lib/irrigation/time";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  const now = new Date();
  const today = getWibDateString(now);

  const [devicesRes, sessionsRes, readingsRes] = await Promise.all([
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
  ]);

  if (devicesRes.error || sessionsRes.error || readingsRes.error) {
    return NextResponse.json(
      { error: "Failed to load dashboard data" },
      { status: 500 }
    );
  }

  const devices = (devicesRes.data ?? []) as Device[];

  // Rekonsiliasi plan yang terlewat. Kegagalan di sini tidak boleh
  // menggagalkan tampilan dashboard.
  await Promise.allSettled(
    devices.map((device) => reconcileDevice(admin, device, now))
  );

  const [plansRes, alertsRes, logsRes] = await Promise.all([
    admin
      .from("irrigation_plans")
      .select("*")
      .eq("plan_date", today)
      .order("device_id", { ascending: true }),
    admin
      .from("alerts")
      .select("*")
      .eq("acknowledged", false)
      .order("created_at", { ascending: false })
      .limit(50),
    admin
      .from("decision_logs")
      .select("*")
      .eq("wib_date", today)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  return NextResponse.json({
    devices,
    sessions: sessionsRes.data ?? [],
    readings: (readingsRes.data ?? []).reverse(),
    plans: plansRes.data ?? [],
    alerts: alertsRes.data ?? [],
    decisionLogs: logsRes.data ?? [],
    today,
  });
}
