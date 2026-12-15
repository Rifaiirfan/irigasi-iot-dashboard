import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { DashboardClient } from "@/components/DashboardClient";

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

  return (
    <DashboardClient
      initialDevices={devicesRes.data ?? []}
      initialSessions={sessionsRes.data ?? []}
      initialReadings={(readingsRes.data ?? []).reverse()}
      initialAlerts={alertsRes.data ?? []}
      userEmail={user.email ?? "Admin"}
    />
  );
}
