import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { DashboardClient } from "@/components/DashboardClient";
import { getWibDateString } from "@/lib/irrigation/time";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const admin = createAdminClient();
  const today = getWibDateString();
  const [devicesRes, sessionsRes, readingsRes, plansRes, alertsRes, logsRes] =
    await Promise.all([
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

  return (
    <DashboardClient
      initialDevices={devicesRes.data ?? []}
      initialSessions={sessionsRes.data ?? []}
      initialReadings={(readingsRes.data ?? []).reverse()}
      initialPlans={plansRes.data ?? []}
      initialAlerts={alertsRes.data ?? []}
      initialDecisionLogs={logsRes.data ?? []}
      initialToday={today}
      userEmail={user.email ?? "Admin"}
    />
  );
}
