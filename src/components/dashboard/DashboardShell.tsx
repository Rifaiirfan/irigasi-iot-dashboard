"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertTriangle,
  Bell,
  Calendar,
  ClipboardList,
  Droplets,
  History,
  Home,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  Sprout,
  Sun,
  X,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { createClient } from "@/lib/supabase/client";
import { applyTheme, setTheme, useTheme } from "@/lib/theme";
import { isDeviceOnline } from "@/lib/device";
import { formatWibDateTime } from "@/lib/format";
import type { AlertType } from "@/lib/types";
import { MOTION_DURATION, MOTION_EASE_OUT } from "@/lib/design-tokens";
import { DashboardProvider, useDashboard } from "./DashboardContext";

const ALERT_TYPE_LABEL: Record<AlertType, string> = {
  offline_at_schedule: "Perangkat offline saat jadwal",
  missed_session: "Sesi otomatis terlewat",
  no_flow: "Tidak ada aliran air",
  flow_while_closed: "Aliran saat valve tertutup",
  over_target: "Kelebihan air",
  under_target: "Kekurangan air",
};

interface NavItem {
  href: string;
  label: string;
  shortLabel: string;
  Icon: typeof Home;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", shortLabel: "Dashboard", Icon: Home },
  { href: "/penjadwalan", label: "Penjadwalan", shortLabel: "Jadwal", Icon: Calendar },
  { href: "/riwayat", label: "Riwayat Sesi", shortLabel: "Riwayat", Icon: History },
  { href: "/pemakaian", label: "Pemakaian", shortLabel: "Pemakaian", Icon: ClipboardList },
  { href: "/petak", label: "Petak & Pengelola", shortLabel: "Petak", Icon: Sprout },
];

export function DashboardShell({ children }: { children: React.ReactNode }) {
  return (
  <DashboardProvider>
    {/* CSS variable for header height - set dynamically via ref */}
    <style>{`
      :root {
        --header-h: 48px;
      }
      @media (max-width: 1023px) {
        :root {
          --header-h: 56px;
        }
      }
    `}</style>
    <ShellContent>{children}</ShellContent>
  </DashboardProvider>
);
}

function ShellContent({ children }: { children: React.ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const pathname = usePathname();
  const theme = useTheme();
  const headerRef = useRef<HTMLElement>(null);
  const [headerHeight, setHeaderHeight] = useState(48);

  // Measure header height dynamically for proper sidebar positioning
  useEffect(() => {
    const updateHeight = () => {
      if (headerRef.current) {
        setHeaderHeight(headerRef.current.offsetHeight);
      }
    };
    updateHeight();
    window.addEventListener('resize', updateHeight);
    return () => window.removeEventListener('resize', updateHeight);
  }, []);

  // Apply CSS variable to root element
  useEffect(() => {
    document.documentElement.style.setProperty('--header-h', `${headerHeight}px`);
  }, [headerHeight]);

  // Scroll active nav item into view on mobile when opened
  useEffect(() => {
    if (sidebarOpen) {
      const activeLink = document.querySelector(`[href="${pathname}"]`);
      if (activeLink) {
        activeLink.scrollIntoView({ block: 'nearest' });
      }
    }
  }, [sidebarOpen, pathname]);

  // Terapkan tema tersimpan ke <html> (sinkronisasi dengan sistem eksternal).
  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  return (
  <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--text)] lg:pl-56">
    {/* Topbar - header with dynamic height reference */}
    <header
      ref={headerRef}
      className="sticky top-0 z-30 border-b"
      style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
    >
      <div className="flex items-center justify-between px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden btn btn-quiet min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border focus:outline-none"
              style={{
                backgroundColor: "var(--water-soft)",
                borderColor: "var(--border)",
                color: "var(--water)",
              }}
              aria-label="Menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div
              className="flex h-9 w-9 items-center justify-center rounded-lg border"
              style={{
                backgroundColor: "var(--water-soft)",
                borderColor: "var(--border)",
                color: "var(--water)",
              }}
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
            <RefreshButton />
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
              transition={{
                duration: MOTION_DURATION.transition,
                ease: MOTION_EASE_OUT,
              }}
              className="absolute top-0 left-0 h-full w-72 border-r p-3 flex flex-col overflow-y-auto overscroll-contain"
              style={{
                backgroundColor: "var(--card)",
                borderColor: "var(--border)",
              }}
            >
              <div className="flex items-center justify-between px-3 mb-2">
                <p
                  className="text-[11px] font-semibold uppercase tracking-wider"
                  style={{ color: "var(--text-muted)" }}
                >
                  Menu
                </p>
                <button
                  type="button"
                  onClick={() => setSidebarOpen(false)}
                  aria-label="Tutup menu"
                  className="btn btn-quiet min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg"
                  style={{ color: "var(--text-muted)" }}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <nav className="space-y-1">
                {NAV_ITEMS.map((item) => (
                  <NavLink
                    key={item.href}
                    item={item}
                    active={pathname === item.href}
                    layoutId="sidebarActiveMobile"
                    onClick={() => setSidebarOpen(false)}
                  />
                ))}
              </nav>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Desktop sidebar - positioned below header */}
      <aside
        className="hidden lg:flex lg:w-56 lg:flex-col lg:fixed lg:pt-[var(--header-h)] lg:h-[calc(100dvh-var(--header-h))] lg:overflow-y-auto lg:overscroll-contain lg:border-r lg:p-3"
        style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
      >
        <p
          className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider"
          style={{ color: "var(--text-muted)" }}
        >
          Menu
        </p>
        <nav className="space-y-1">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.href}
              item={item}
              active={pathname === item.href}
              layoutId="sidebarActive"
            />
          ))}
        </nav>
      </aside>

      {/* Main content - scrollable area with bottom padding for fixed nav */}
      <main className="flex-1 p-4 sm:p-6 max-w-5xl w-full mx-auto overflow-y-auto pb-20" style={{ paddingTop: "var(--header-h)" }}>
        {children}
      </main>
      
      {/* Bottom tab bar (mobile) */}
      <nav
        aria-label="Navigasi utama"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t"
        style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
      >
        <div className="flex">
          {NAV_ITEMS.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className="relative flex-1 min-h-[56px] flex flex-col items-center justify-center gap-1 px-1 text-[10px] sm:text-[11px] font-medium"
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
                <span className="truncate max-w-full">{item.shortLabel}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

function NavLink({
  item,
  active,
  layoutId,
  onClick,
}: {
  item: NavItem;
  active: boolean;
  layoutId: string;
  onClick?: () => void;
}) {
  return (
    <Link
      href={item.href}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className="relative w-full min-h-[44px] flex items-center gap-2.5 rounded-lg px-3 text-sm font-medium cursor-pointer"
      style={{ color: active ? "var(--primary-fg)" : "var(--text)" }}
    >
      {active && (
        <motion.span
          layoutId={layoutId}
          transition={{
            duration: MOTION_DURATION.transition,
            ease: MOTION_EASE_OUT,
          }}
          className="absolute inset-0 rounded-lg"
          style={{ backgroundColor: "var(--primary)" }}
        />
      )}
      <item.Icon className="relative z-10 h-4 w-4 shrink-0" />
      <span className="relative z-10">{item.label}</span>
    </Link>
  );
}

function ThemeToggle() {
  const theme = useTheme();

  return (
    <motion.button
      type="button"
      onClick={() => setTheme(theme === "light" ? "dark" : "light")}
      whileTap={{ scale: 0.94 }}
      transition={{ duration: MOTION_DURATION.micro }}
      aria-label={
        theme === "light" ? "Aktifkan mode gelap" : "Aktifkan mode terang"
      }
      className="btn btn-quiet min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border focus:outline-none"
      style={{
        borderColor: "var(--border)",
        backgroundColor: "var(--card)",
        color: "var(--text)",
      }}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={theme}
          initial={{ rotate: -90, opacity: 0, scale: 0.6 }}
          animate={{ rotate: 0, opacity: 1, scale: 1 }}
          exit={{ rotate: 90, opacity: 0, scale: 0.6 }}
          transition={{ duration: MOTION_DURATION.micro }}
          className="inline-flex"
        >
          {theme === "light" ? (
            <Moon className="h-4 w-4" />
          ) : (
            <Sun className="h-4 w-4" />
          )}
        </motion.span>
      </AnimatePresence>
    </motion.button>
  );
}

function RefreshButton() {
  const { refreshData, refreshing } = useDashboard();

  return (
    <motion.button
      type="button"
      onClick={() => void refreshData()}
      whileTap={{ scale: 0.94 }}
      transition={{ duration: MOTION_DURATION.micro }}
      disabled={refreshing}
      aria-label="Muat ulang data"
      aria-busy={refreshing || undefined}
      className="btn btn-quiet min-h-[44px] min-w-[44px] sm:px-3 inline-flex items-center justify-center gap-1.5 rounded-lg border text-xs font-medium focus:outline-none"
      style={{
        borderColor: "var(--border)",
        backgroundColor: "var(--card)",
        color: "var(--text)",
      }}
    >
      <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
      <span className="hidden sm:inline">{refreshing ? "Memuat..." : "Muat Ulang"}</span>
    </motion.button>
  );
}

function NotificationButton() {
  const { alerts, devices, sessions, acknowledgeAlert } = useDashboard();
  const [notifOpen, setNotifOpen] = useState(false);

  const notifications = useMemo(() => {
    const list: {
      id: string;
      title: string;
      detail: string;
      alertId?: string;
    }[] = [];

    for (const alert of alerts) {
      const device = devices.find((d) => d.id === alert.device_id);
      list.push({
        id: `alert-${alert.id}`,
        alertId: alert.id,
        title: `${device?.name ?? alert.device_id}: ${
          ALERT_TYPE_LABEL[alert.type] ?? alert.type
        }`,
        detail: alert.message,
      });
    }

    for (const device of devices) {
      if (!isDeviceOnline(device.last_seen_at)) {
        list.push({
          id: `offline-${device.id}`,
          title: `${device.name} offline`,
          detail: device.last_seen_at
            ? `Terakhir aktif ${formatWibDateTime(device.last_seen_at)}`
            : "Belum pernah mengirim data",
        });
      }
    }

    for (const session of sessions.slice(0, 5)) {
      if (
        session.stop_reason === "TIDAK_ADA_ALIRAN" ||
        session.stop_reason === "BATAS_WAKTU_MAKSIMUM"
      ) {
        list.push({
          id: `session-${session.id}`,
          title: `${session.device_id}: ${session.stop_reason}`,
          detail: `Berhenti di ${session.actual_liter.toFixed(2)} L`,
        });
      }
    }

    // Notifikasi jadwal berjalan: device yang schedule-enabled dan valve terbuka
    const runningSchedules = devices.filter(
      (d) => d.schedule_enabled && d.is_valve_open
    );
    for (const device of runningSchedules) {
      list.push({
        id: `schedule-${device.id}`,
        title: `${device.name} sedang menyiram (jadwal)`,
        detail: `Jadwalkan otomatis aktif pada ${device.schedule_time}`,
      });
    }

    return list;
  }, [alerts, devices, sessions]);

  return (
    <div className="relative">
      <motion.button
        type="button"
        onClick={() => setNotifOpen(!notifOpen)}
        whileTap={{ scale: 0.94 }}
        transition={{ duration: MOTION_DURATION.micro }}
        aria-label="Notifikasi"
        aria-expanded={notifOpen}
        className="btn btn-quiet relative min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border focus:outline-none"
        style={{
          borderColor: "var(--border)",
          backgroundColor: "var(--card)",
          color: "var(--text)",
        }}
      >
        <Bell className="h-4 w-4" />
        {notifications.length > 0 && (
          <span
            className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold tabular-nums"
            style={{ backgroundColor: "var(--amber)", color: "#FFFFFF" }}
          >
            {notifications.length}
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
            className="absolute right-0 top-12 w-72 sm:w-80 max-w-[calc(100vw-2rem)] rounded-xl border p-3 shadow-md z-40"
            style={{
              backgroundColor: "var(--card)",
              borderColor: "var(--border)",
            }}
          >
            <div className="mb-2 flex items-center justify-between gap-2 text-xs font-semibold">
              <span>Notifikasi ({notifications.length})</span>
              <div className="flex items-center gap-2">
                {alerts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void acknowledgeAlert()}
                    className="btn btn-ghost rounded-md px-2 min-h-[32px] text-[11px] font-medium underline focus:outline-none"
                  >
                    Tandai semua
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setNotifOpen(false)}
                  aria-label="Tutup panel notifikasi"
                  className="btn btn-quiet rounded-md p-1.5 min-h-[32px] min-w-[32px] inline-flex items-center justify-center focus:outline-none"
                  style={{ color: "var(--text-muted)" }}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {notifications.length === 0 ? (
              <p
                className="text-sm py-1"
                style={{ color: "var(--text-muted)" }}
              >
                Semua perangkat dan sesi normal.
              </p>
            ) : (
              <ul className="space-y-2 max-h-64 overflow-y-auto">
                {notifications.map((item) => (
                  <li
                    key={item.id}
                    className="rounded-lg border p-2 text-xs"
                    style={{
                      backgroundColor: "var(--amber-soft)",
                      borderColor: "var(--amber)",
                    }}
                  >
                    <p
                      className="font-semibold flex items-start gap-1.5"
                      style={{ color: "var(--amber)" }}
                    >
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      <span>{item.title}</span>
                    </p>
                    <p className="mt-0.5" style={{ color: "var(--text)" }}>
                      {item.detail}
                    </p>
                    {item.alertId && (
                      <button
                        type="button"
                        onClick={() => void acknowledgeAlert(item.alertId)}
                        className="btn btn-ghost mt-1 rounded-md px-2 min-h-[32px] text-[11px] font-medium underline focus:outline-none"
                      >
                        Tandai dibaca
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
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
      whileTap={{ scale: 0.94 }}
      transition={{ duration: MOTION_DURATION.micro }}
      aria-label="Keluar"
      className="btn btn-subtle relative min-h-[44px] min-w-[44px] sm:px-3 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold focus:outline-none"
    >
      <LogOut className="h-4 w-4" />
      <span className="hidden sm:inline">Keluar</span>
    </motion.button>
  );
}
