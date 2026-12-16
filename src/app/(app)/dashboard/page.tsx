import { DashboardTab } from "@/components/dashboard/DashboardTab";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default function DashboardPage() {
  return <DashboardTab />;
}