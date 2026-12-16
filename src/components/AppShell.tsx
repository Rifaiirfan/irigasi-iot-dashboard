"use client";

import { DashboardShell } from "./dashboard/DashboardShell";

export function AppShell({ children }: { children: React.ReactNode }) {
  return <DashboardShell>{children}</DashboardShell>;
}
