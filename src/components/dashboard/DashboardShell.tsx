"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Menu, Home, Calendar, Droplets, Bell, LogOut, Moon, Sun } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { createClient } from "@/lib/supabase/client";
import { setTheme, useTheme } from "@/lib/theme";
import type { AlertType } from "@/lib/types";
import { DashboardProvider, useDashboard } from "./DashboardContext";

const MOTION_DURATION = { transition: 0.15, animation: 0.3 };
const MOTION_EASE_OUT = [0.34, 1, 0.64, 1] as const;

const ALERT_TYPE_LABEL: Record<AlertType, string> = {
  offline_at_schedule: "Perangkat offline saat jadwal",
  missed_session: "Sesi otomatis terlewat",
  no_flow: "Tidak ada aliran air",
  flow_while_closed: "Aliran saat valve tertutup",
  over_target: "Kelebihan air",
  under_target: "Kekurangan air",
};

export function DashboardShell({ children }: { children: React.ReactNode }) {
  return (
    <DashboardProvider>
      <ShellContent>{children}</ShellContent>
    </DashboardProvider>
  );
}

function ShellContent({ children }: { children: React.ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const pathname = usePathname();

  // Tab config: matches requirements exactly
  const navItems: { id: string; label: string; Icon: typeof Home }[] = [
    { id: "/dashboard", label: "Dashboard", Icon: Home },
    { id: "/penjadwalan", label: "Penjadwalan", Icon: Calendar },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--text)] lg:pl-56">
      {/* Topbar */}
      <header className="sticky top-0 z-30 border-b" style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}>
        <div className="flex items-center justify-between px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border cursor-pointer"
              style={{ backgroundColor: "var(--water-soft)", borderColor: "var(--border)", color: "var(--water)" }}
              aria-label="Menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div
              className="flex h-9 w-9 items-center justify-center rounded-lg border"
              style={{ backgroundColor: "var(--water-soft)", borderColor: "var(--border)", color: "var(--water)" }}
            >
              <Droplets className="h-5 w-5" />
            </div>
            <div>
              <span
                className="font-display text-base font-bold tracking-tight"
                style={{ color: "var(--text)" }}
              >
                HydroFlow
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <ThemeToggle />
            <NotificationButton />
            <LogoutButton />
          </div>
        </div>
      </header>

      {/* Mobile sidebar overlay */}
      <AnimatePresence>
        {sidebarOpen && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/30"
              onClick={() => setSidebarOpen(false)}
            />
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ duration: MOTION_DURATION.transition, ease: MOTION_EASE_OUT }}
              className="absolute top-0 left-0 h-full w-72 border-r p-3 flex flex-col"
              style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
            >
              <p
                className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider"
                style={{ color: "var(--text-muted)" }}
              >
                Menu
              </p>
              <nav className="space-y-1">
                {navItems.map(item => (
                  <Link
                    key={item.id}
                    href={item.id}
                    onClick={() => setSidebarOpen(false)}
                    aria-current={pathname === item.id ? "page" : undefined}
                    className="relative w-full min-h-[44px] flex items-center gap-2.5 rounded-lg px-3 text-sm font-medium cursor-pointer"
                    style={{ color: pathname === item.id ? "var(--primary-fg)" : "var(--text)" }}
                  >
                    {pathname === item.id && (
                      <motion.span
                        layoutId="sidebarActive"
                        transition={{ duration: MOTION_DURATION.transition, ease: MOTION_EASE_OUT }}
                        className="absolute inset-0 rounded-lg"
                        style={{ backgroundColor: "var(--primary)" }}
                      />
                    )}
                    <item.Icon className="relative z-10 h-4 w-4 shrink-0" />
                    <span className="relative z-10">{item.label}</span>
                  </Link>
                ))}
              </nav>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Desktop sidebar */}
      <aside
        className="hidden lg:flex lg:w-56 lg:flex-col lg:fixed lg:inset-y-0 border-r p-3"
        style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
      >
        <p
          className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider"
          style={{ color: "var(--text-muted)" }}
        >
          Menu
        </p>
        <nav className="space-y-1">
          {navItems.map(item => (
            <Link
              key={item.id}
              href={item.id}
              aria-current={pathname === item.id ? "page" : undefined}
              className="relative w-full min-h-[44px] flex items-center gap-2.5 rounded-lg px-3 text-sm font-medium cursor-pointer"
              style={{ color: pathname === item.id ? "var(--primary-fg)" : "var(--text)" }}
            >
              {pathname === item.id && (
                <motion.span
                  layoutId="sidebarActive"
                  transition={{ duration: MOTION_DURATION.transition, ease: MOTION_EASE_OUT }}
                  className="absolute inset-0 rounded-lg"
                  style={{ backgroundColor: "var(--primary)" }}
                />
              )}
              <item.Icon className="relative z-10 h-4 w-4 shrink-0" />
              <span className="relative z-10">{item.label}</span>
            </Link>
          ))}
        </nav>
      </aside>

      {/* Main content */}
      <main className="flex-1 p-4 sm:p-6 pb-24 lg:pb-6 max-w-5xl w-full mx-auto">
        {children}
      </main>

      {/* Bottom tab bar (mobile) */}
      <nav
        aria-label="Navigasi utama"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t"
        style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
      >
        <div className="flex">
          {navItems.map(item => {
            const active = pathname === item.id;
            return (
              <Link
                key={item.id}
                href={item.id}
                aria-current={active ? "page" : undefined}
                className="relative flex-1 min-h-[56px] flex flex-col items-center justify-center gap-1 text-xs font-medium"
                style={{
                  color: active ? "var(--primary)" : "var(--text-muted)",
                  paddingBottom: "env(safe-area-inset-bottom)",
                }}
              >
                {active && (
                  <span
                    className="absolute top-0 h-0.5 w-8 rounded-full"
                    style={{ backgroundColor: "var(--primary)" }}
                  />
                )}
                <item.Icon className="h-5 w-5" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

function ThemeToggle() {
  const theme = useTheme();

  return (
    <motion.button
      type="button"
      onClick={() => setTheme(theme === "light" ? "dark" : "light")}
      whileTap={{ scale: 0.98 }}
      aria-label={theme === "light" ? "Aktifkan mode gelap" : "Aktifkan mode terang"}
      className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border cursor-pointer"
      style={{ borderColor: "var(--border)", backgroundColor: "var(--card)", color: "var(--text)" }}
    >
      {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
    </motion.button>
  );
}

function NotificationButton() {
  const { alerts } = useDashboard();
  const [notifOpen, setNotifOpen] = useState(false);

  return (
    <div className="relative">
      <motion.button
        type="button"
        onClick={() => setNotifOpen(!notifOpen)}
        aria-label="Notifikasi"
        aria-expanded={notifOpen}
        className="relative min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border cursor-pointer"
        style={{ borderColor: "var(--border)", backgroundColor: "var(--card)", color: "var(--text)" }}
      >
        <Bell className="h-4 w-4" />
        {alerts.length > 0 && (
          <span
            className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold tabular-nums"
            style={{ backgroundColor: "var(--amber)", color: "#FFFFFF" }}
          >
            {alerts.length}
          </span>
        )}
      </motion.button>

      <AnimatePresence>
        {notifOpen && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: MOTION_DURATION.transition }}
            className="absolute right-0 top-12 w-72 sm:w-80 max-w-[calc(100vw-2rem)] rounded-xl border p-3"
            style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
          >
            <p className="font-semibold mb-2">Notifikasi</p>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {alerts.length === 0 ? (
                <p className="text-sm" style={{ color: "var(--text-muted)" }}>Tidak ada notifikasi</p>
              ) : (
                alerts.slice(0, 5).map(alert => (
                  <div key={alert.id} className="p-2 rounded border" style={{ borderColor: "var(--border)" }}>
                    <p className="text-sm font-medium">
                      {ALERT_TYPE_LABEL[alert.type] ?? "Notifikasi"}
                    </p>
                    <p className="text-xs" style={{ color: "var(--text-muted)" }}>{alert.message}</p>
                  </div>
                ))
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function LogoutButton() {
  const router = useRouter();

  const handleLogout = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  };

  return (
    <motion.button
      type="button"
      onClick={handleLogout}
      aria-label="Keluar"
      className="relative min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border cursor-pointer"
      style={{ borderColor: "var(--border)", backgroundColor: "var(--card)", color: "var(--text)" }}
    >
      <LogOut className="h-4 w-4" />
    </motion.button>
  );
}