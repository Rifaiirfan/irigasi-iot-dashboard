"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  Bell,
  ClipboardList,
  Droplets,
  History,
  LayoutGrid,
  Loader2,
  LogOut,
  Moon,
  OctagonAlert,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Scale,
  Sprout,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { Device, IrrigationSession, Reading } from "@/lib/types";
import {
  MOTION_DURATION,
  MOTION_EASE_OUT,
  MOTION_STAGGER,
} from "@/lib/design-tokens";
import { HistoryChart } from "./HistoryChart";
import { AnimatedNumber } from "./ui/AnimatedNumber";
import { OnlineBadge, ValveStatusBadge } from "./ui/StatusBadge";
import { VolumeProgress } from "./ui/VolumeProgress";
import { CommandStepper, type CommandPhase } from "./ui/CommandStepper";
import { DashboardSkeleton } from "./ui/DashboardSkeleton";
import { Toast, type ToastMessage } from "./ui/Toast";

interface DashboardClientProps {
  initialDevices: Device[];
  initialSessions: IrrigationSession[];
  initialReadings: Reading[];
  userEmail: string;
}

type NavTab = "overview" | "equalization" | "history" | "usage" | "manage";

function isDeviceOnline(lastSeenAt: string | null): boolean {
  if (!lastSeenAt) return false;
  return Date.now() - new Date(lastSeenAt).getTime() < 90_000;
}

function formatTime(iso: string | null): string {
  if (!iso) return "-";
  return new Date(iso).toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function calcDiffPercent(actual: number, target: number): string {
  if (target <= 0) return "0.0%";
  const diff = ((actual - target) / target) * 100;
  const sign = diff > 0 ? "+" : "";
  return `${sign}${diff.toFixed(1)}%`;
}

export function DashboardClient({
  initialDevices,
  initialSessions,
  initialReadings,
  userEmail,
}: DashboardClientProps) {
  const router = useRouter();
  const prefersReduced = useReducedMotion();

  const [devices, setDevices] = useState<Device[]>(initialDevices);
  const [sessions, setSessions] =
    useState<IrrigationSession[]>(initialSessions);
  const [readings, setReadings] = useState<Reading[]>(initialReadings);
  const [hydrated, setHydrated] = useState(false);

  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [activeTab, setActiveTab] = useState<NavTab>("overview");
  const [notifOpen, setNotifOpen] = useState(false);
  const [usageMonth, setUsageMonth] = useState<string>(() =>
    new Date().toISOString().slice(0, 7)
  );

  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(
    initialDevices[0]?.id ?? "petak-1"
  );
  const [targetInput, setTargetInput] = useState<string>(
    String(initialDevices[0]?.last_target_liter ?? 2)
  );
  const [sending, setSending] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  // Pelacakan status perintah untuk Stepper animasi
  const [trackedCmd, setTrackedCmd] = useState<{
    deviceId: string;
    phase: CommandPhase;
  } | null>(null);

  // Stagger kartu hanya saat pertama kali dimuat
  const initialAnimatedRef = useRef(false);
  useEffect(() => {
    setHydrated(true);
    const savedTheme = window.localStorage.getItem("hf_theme");
    if (savedTheme === "dark") {
      setTheme("dark");
      document.documentElement.setAttribute("data-theme", "dark");
    }
    const t = setTimeout(() => {
      initialAnimatedRef.current = true;
    }, 500);
    return () => clearTimeout(t);
  }, []);

  function toggleTheme() {
    const next = theme === "light" ? "dark" : "light";
    setTheme(next);
    if (next === "dark") {
      document.documentElement.setAttribute("data-theme", "dark");
    } else {
      document.documentElement.removeAttribute("data-theme");
    }
    window.localStorage.setItem("hf_theme", next);
  }

  function showToast(type: "ok" | "err", text: string) {
    setToast({ id: Date.now(), type, text });
  }

  // Form tambah / edit petak & pengelola
  const [newId, setNewId] = useState("");
  const [newName, setNewName] = useState("");
  const [newOwner, setNewOwner] = useState("");
  const [newTarget, setNewTarget] = useState("2");
  const [savingDevice, setSavingDevice] = useState(false);

  const [editingDevice, setEditingDevice] = useState<Device | null>(null);
  const [editName, setEditName] = useState("");
  const [editOwner, setEditOwner] = useState("");
  const [editTarget, setEditTarget] = useState("2");

  const refreshData = useCallback(
    async (manual = false) => {
      if (manual) setRefreshing(true);
      try {
        const res = await fetch("/api/dashboard", { cache: "no-store" });
        if (res.status === 401) {
          router.push("/login");
          return;
        }
        if (!res.ok) {
          setFetchError("Gagal memuat data terbaru dari server.");
          return;
        }
        const data = await res.json();
        setDevices(data.devices ?? []);
        setSessions(data.sessions ?? []);
        setReadings(data.readings ?? []);
        setFetchError(null);
      } catch {
        setFetchError("Koneksi ke server terputus. Mencoba ulang...");
      } finally {
        if (manual) setRefreshing(false);
      }
    },
    [router]
  );

  useEffect(() => {
    const timer = setInterval(() => refreshData(false), 10_000);
    return () => clearInterval(timer);
  }, [refreshData]);

  // Sinkronkan fase stepper perintah dari status perangkat aktual
  useEffect(() => {
    if (!trackedCmd) return;
    const dev = devices.find((d) => d.id === trackedCmd.deviceId);
    if (!dev) return;

    if (
      (trackedCmd.phase === "waiting" || trackedCmd.phase === "received") &&
      dev.is_valve_open
    ) {
      setTrackedCmd({ deviceId: dev.id, phase: "running" });
    } else if (trackedCmd.phase === "running" && !dev.is_valve_open) {
      setTrackedCmd({ deviceId: dev.id, phase: "done" });
    }
  }, [devices, trackedCmd]);

  const notifications = useMemo(() => {
    const list: { id: string; title: string; detail: string }[] = [];
    for (const d of devices) {
      if (!isDeviceOnline(d.last_seen_at)) {
        list.push({
          id: `off-${d.id}`,
          title: `${d.name} offline`,
          detail: d.last_seen_at
            ? `Terakhir aktif ${formatTime(d.last_seen_at)}`
            : "Belum pernah mengirim data",
        });
      }
    }
    for (const s of sessions.slice(0, 5)) {
      if (
        s.stop_reason === "TIDAK_ADA_ALIRAN" ||
        s.stop_reason === "BATAS_WAKTU_MAKSIMUM"
      ) {
        list.push({
          id: `sess-${s.id}`,
          title: `${s.device_id}: ${s.stop_reason}`,
          detail: `Berhenti di ${s.actual_liter.toFixed(2)} L`,
        });
      }
    }
    return list;
  }, [devices, sessions]);

  const usageRows = useMemo(() => {
    const monthKey = (iso: string) => {
      const d = new Date(iso);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    };

    return devices.map((d) => {
      const monthSessions = sessions.filter(
        (s) => s.device_id === d.id && monthKey(s.started_at) === usageMonth
      );
      const completed = monthSessions.filter((s) => s.status === "completed");
      const active = monthSessions.filter((s) => s.status === "active");
      const totalTarget = completed.reduce((sum, s) => sum + s.target_liter, 0);
      const totalActual = completed.reduce((sum, s) => sum + s.actual_liter, 0);
      const sessionCount = completed.length;
      const avgActual = sessionCount > 0 ? totalActual / sessionCount : 0;
      const lastSession = monthSessions[0] ?? null;

      return {
        deviceId: d.id,
        deviceName: d.name,
        ownerName: d.owner_name?.trim() || "-",
        sessionCount,
        activeCount: active.length,
        totalTarget,
        totalActual,
        avgActual,
        diffPercent: calcDiffPercent(totalActual, totalTarget),
        lastWatering: lastSession?.started_at ?? null,
        isOnline: isDeviceOnline(d.last_seen_at),
      };
    });
  }, [devices, sessions, usageMonth]);

  const usageTotals = useMemo(() => {
    const sessionCount = usageRows.reduce((sum, r) => sum + r.sessionCount, 0);
    const activeCount = usageRows.reduce((sum, r) => sum + r.activeCount, 0);
    const totalTarget = usageRows.reduce((sum, r) => sum + r.totalTarget, 0);
    const totalActual = usageRows.reduce((sum, r) => sum + r.totalActual, 0);
    return {
      sessionCount,
      activeCount,
      totalTarget,
      totalActual,
      avgActual: sessionCount > 0 ? totalActual / sessionCount : 0,
      diffPercent: calcDiffPercent(totalActual, totalTarget),
    };
  }, [usageRows]);

  async function sendCommand(
    deviceId: string,
    action: "open" | "stop",
    targetLiter?: number
  ) {
    setSending(true);
    try {
      const res = await fetch("/api/command", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId, action, targetLiter }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast("err", json.error || "Gagal mengirim perintah.");
        return;
      }

      if (action === "open") {
        setTrackedCmd({ deviceId, phase: "waiting" });
        setTimeout(() => {
          setTrackedCmd((prev) =>
            prev && prev.deviceId === deviceId && prev.phase === "waiting"
              ? { deviceId, phase: "received" }
              : prev
          );
        }, 3500);
        showToast(
          "ok",
          `Perintah buka (${targetLiter} L) dikirim ke ${deviceId}.`
        );
      } else {
        setTrackedCmd({ deviceId, phase: "done" });
        showToast("ok", `Perintah stop darurat dikirim ke ${deviceId}.`);
      }

      await refreshData(false);
    } catch {
      showToast("err", "Koneksi gagal saat mengirim perintah.");
    } finally {
      setSending(false);
    }
  }

  async function handleOpenSubmit(e: React.FormEvent) {
    e.preventDefault();
    const targetDevice = devices.find((d) => d.id === selectedDeviceId);
    if (!targetDevice || !isDeviceOnline(targetDevice.last_seen_at)) {
      showToast(
        "err",
        `Perintah buka valve tidak bisa terkirim: ${selectedDeviceId} sedang offline.`
      );
      return;
    }
    const parsed = Number(targetInput);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      showToast("err", "Target liter harus lebih dari 0.");
      return;
    }
    await sendCommand(selectedDeviceId, "open", parsed);
  }

  async function handleCreateDevice(e: React.FormEvent) {
    e.preventDefault();
    setSavingDevice(true);
    try {
      const res = await fetch("/api/devices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: newId,
          name: newName,
          ownerName: newOwner,
          defaultTargetLiter: Number(newTarget) || 2,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast("err", json.error || "Gagal menambah petak.");
        return;
      }
      setNewId("");
      setNewName("");
      setNewOwner("");
      setNewTarget("2");
      showToast("ok", `Petak '${json.device.name}' ditambahkan.`);
      await refreshData(false);
    } catch {
      showToast("err", "Gagal terhubung ke server.");
    } finally {
      setSavingDevice(false);
    }
  }

  function startEditDevice(d: Device) {
    setEditingDevice(d);
    setEditName(d.name);
    setEditOwner(d.owner_name ?? "");
    setEditTarget(String(d.last_target_liter));
  }

  async function handleUpdateDevice(e: React.FormEvent) {
    e.preventDefault();
    if (!editingDevice) return;
    setSavingDevice(true);
    try {
      const res = await fetch("/api/devices", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingDevice.id,
          name: editName,
          ownerName: editOwner,
          defaultTargetLiter: Number(editTarget) || 2,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast("err", json.error || "Gagal memperbarui petak.");
        return;
      }
      setEditingDevice(null);
      showToast("ok", "Data petak & pengelola diperbarui.");
      await refreshData(false);
    } catch {
      showToast("err", "Gagal terhubung ke server.");
    } finally {
      setSavingDevice(false);
    }
  }

  async function handleDeleteDevice(d: Device) {
    if (
      !window.confirm(`Hapus petak "${d.name}" (${d.id}) beserta riwayatnya?`)
    ) {
      return;
    }
    setSavingDevice(true);
    try {
      const res = await fetch(
        `/api/devices?id=${encodeURIComponent(d.id)}`,
        { method: "DELETE" }
      );
      const json = await res.json();
      if (!res.ok) {
        showToast("err", json.error || "Gagal menghapus petak.");
        return;
      }
      if (editingDevice?.id === d.id) setEditingDevice(null);
      showToast("ok", `Petak '${d.name}' dihapus.`);
      await refreshData(false);
    } catch {
      showToast("err", "Gagal terhubung ke server.");
    } finally {
      setSavingDevice(false);
    }
  }

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  const navItems: {
    id: NavTab;
    label: string;
    shortLabel: string;
    Icon: typeof LayoutGrid;
  }[] = [
    { id: "overview", label: "Ringkasan & Kontrol", shortLabel: "Ringkasan", Icon: LayoutGrid },
    { id: "equalization", label: "Pemerataan Air", shortLabel: "Pemerataan", Icon: Scale },
    { id: "history", label: "Riwayat Sesi", shortLabel: "Riwayat", Icon: History },
    { id: "usage", label: "Pemakaian", shortLabel: "Pemakaian", Icon: ClipboardList },
    { id: "manage", label: "Petak & Pengelola", shortLabel: "Petak", Icon: Sprout },
  ];

  const totalOnline = devices.filter((d) => isDeviceOnline(d.last_seen_at)).length;
  const totalOpen = devices.filter(
    (d) => isDeviceOnline(d.last_seen_at) && d.is_valve_open
  ).length;
  const totalLiterActive = devices.reduce(
    (sum, d) => sum + d.last_session_liter,
    0
  );

  // Fokus utama: petak yang sedang menyiram, atau petak terpilih
  const activeIrrigatingDevice = devices.find(
    (d) => isDeviceOnline(d.last_seen_at) && d.is_valve_open
  );
  const focusDevice =
    activeIrrigatingDevice ??
    devices.find((d) => d.id === selectedDeviceId) ??
    devices[0];
  const otherDevices = devices.filter((d) => d.id !== focusDevice?.id);

  const selectedDevice = devices.find((d) => d.id === selectedDeviceId);
  const selectedDeviceOnline = selectedDevice
    ? isDeviceOnline(selectedDevice.last_seen_at)
    : false;

  const getStaggerDelay = (index: number) => {
    if (prefersReduced || initialAnimatedRef.current) return 0;
    return Math.min(index * MOTION_STAGGER.step, MOTION_STAGGER.maxDelay);
  };

  return (
    <div className="min-h-screen flex flex-col pb-20 lg:pb-0">
      {/* Topbar */}
      <header
        className="sticky top-0 z-30 border-b"
        style={{
          backgroundColor: "var(--card)",
          borderColor: "var(--border)",
        }}
      >
        <div className="flex items-center justify-between px-4 py-2.5">
          <div className="flex items-center gap-2.5">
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
              <span
                className="hidden sm:inline ml-2 text-xs"
                style={{ color: "var(--text-muted)" }}
              >
                {userEmail}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <motion.button
              type="button"
              onClick={toggleTheme}
              whileTap={prefersReduced ? undefined : { scale: 0.98 }}
              aria-label={theme === "light" ? "Aktifkan mode gelap" : "Aktifkan mode terang"}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border cursor-pointer"
              style={{
                borderColor: "var(--border)",
                backgroundColor: "var(--card)",
                color: "var(--text)",
              }}
            >
              {theme === "light" ? (
                <Moon className="h-4 w-4" />
              ) : (
                <Sun className="h-4 w-4" />
              )}
            </motion.button>

            <div className="relative">
              <motion.button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                whileTap={prefersReduced ? undefined : { scale: 0.98 }}
                aria-label="Notifikasi"
                className="relative min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border cursor-pointer"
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
                    style={{
                      backgroundColor: "var(--amber)",
                      color: "#FFFFFF",
                    }}
                  >
                    {notifications.length}
                  </span>
                )}
              </motion.button>

              <AnimatePresence>
                {notifOpen && (
                  <motion.div
                    initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 4 }}
                    transition={{
                      duration: MOTION_DURATION.micro,
                      ease: MOTION_EASE_OUT,
                    }}
                    className="absolute right-0 mt-2 w-72 rounded-xl border p-3 shadow-md z-40"
                    style={{
                      backgroundColor: "var(--card)",
                      borderColor: "var(--border)",
                    }}
                  >
                    <div className="mb-2 flex items-center justify-between text-xs font-semibold">
                      <span>Notifikasi ({notifications.length})</span>
                      <button
                        type="button"
                        onClick={() => setNotifOpen(false)}
                        aria-label="Tutup panel notifikasi"
                        className="p-1"
                        style={{ color: "var(--text-muted)" }}
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    {notifications.length === 0 ? (
                      <p
                        className="text-xs py-2"
                        style={{ color: "var(--text-muted)" }}
                      >
                        Semua perangkat dan sesi normal.
                      </p>
                    ) : (
                      <ul className="space-y-2 max-h-60 overflow-y-auto">
                        {notifications.map((n) => (
                          <li
                            key={n.id}
                            className="rounded-lg border p-2 text-xs"
                            style={{
                              backgroundColor: "var(--amber-soft)",
                              borderColor: "var(--amber)",
                            }}
                          >
                            <p
                              className="font-semibold"
                              style={{ color: "var(--amber)" }}
                            >
                              {n.title}
                            </p>
                            <p
                              className="mt-0.5"
                              style={{ color: "var(--text)" }}
                            >
                              {n.detail}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <motion.button
              type="button"
              onClick={() => refreshData(true)}
              whileTap={prefersReduced ? undefined : { scale: 0.98 }}
              aria-label="Muat ulang data"
              className="min-h-[44px] min-w-[44px] sm:px-3 inline-flex items-center justify-center gap-1.5 rounded-lg border text-xs font-medium cursor-pointer"
              style={{
                borderColor: "var(--border)",
                backgroundColor: "var(--card)",
                color: "var(--text)",
              }}
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
              />
              <span className="hidden sm:inline">Muat Ulang</span>
            </motion.button>

            <motion.button
              type="button"
              onClick={handleLogout}
              whileTap={prefersReduced ? undefined : { scale: 0.98 }}
              aria-label="Keluar"
              className="min-h-[44px] min-w-[44px] sm:px-3 inline-flex items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold cursor-pointer"
              style={{
                borderColor: "var(--border)",
                backgroundColor: "var(--bg-subtle)",
                color: "var(--text)",
              }}
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Keluar</span>
            </motion.button>
          </div>
        </div>
      </header>

      <div className="flex flex-1">
        {/* Sidebar Desktop */}
        <aside
          className="hidden lg:flex lg:w-56 lg:flex-col border-r p-3"
          style={{
            backgroundColor: "var(--card)",
            borderColor: "var(--border)",
          }}
        >
          <p
            className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider"
            style={{ color: "var(--text-muted)" }}
          >
            Menu
          </p>
          <nav className="space-y-1">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              const Icon = item.Icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className="relative w-full min-h-[44px] flex items-center gap-2.5 rounded-lg px-3 text-sm font-medium cursor-pointer"
                  style={{
                    color: active ? "var(--primary-fg)" : "var(--text)",
                  }}
                >
                  {active && (
                    <motion.span
                      layoutId="sidebarActive"
                      transition={{
                        duration: MOTION_DURATION.transition,
                        ease: MOTION_EASE_OUT,
                      }}
                      className="absolute inset-0 rounded-lg"
                      style={{ backgroundColor: "var(--primary)" }}
                    />
                  )}
                  <Icon className="relative z-10 h-4 w-4 shrink-0" />
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Konten Utama */}
        <main className="flex-1 p-4 sm:p-6 max-w-5xl w-full mx-auto space-y-5">
          {fetchError && (
            <div
              className="flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm"
              style={{
                backgroundColor: "var(--amber-soft)",
                borderColor: "var(--amber)",
                color: "var(--amber)",
              }}
            >
              <span className="flex items-center gap-2 font-medium">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {fetchError}
              </span>
              <button
                type="button"
                onClick={() => refreshData(true)}
                className="underline text-xs font-semibold shrink-0"
              >
                Coba lagi
              </button>
            </div>
          )}

          {!hydrated ? (
            <DashboardSkeleton />
          ) : (
            <motion.div
              key={activeTab}
              initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: MOTION_DURATION.transition,
                ease: MOTION_EASE_OUT,
              }}
              className="space-y-5"
            >
              {/* TAB 1: RINGKASAN & KONTROL */}
              {activeTab === "overview" && (
                <>
                  {/* Baris ringkasan kompak */}
                  <div
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs sm:text-sm"
                    style={{
                      backgroundColor: "var(--card)",
                      borderColor: "var(--border)",
                    }}
                  >
                    <div className="flex items-center gap-2">
                      <span style={{ color: "var(--text-muted)" }}>Online:</span>
                      <strong className="tabular-nums">
                        {totalOnline} / {devices.length}
                      </strong>
                    </div>
                    <div className="flex items-center gap-2">
                      <span style={{ color: "var(--text-muted)" }}>
                        Valve terbuka:
                      </span>
                      <strong
                        className="tabular-nums"
                        style={{ color: "var(--primary)" }}
                      >
                        {totalOpen}
                      </strong>
                    </div>
                    <div className="flex items-center gap-2">
                      <span style={{ color: "var(--text-muted)" }}>
                        Total sesi aktif:
                      </span>
                      <strong
                        className="tabular-nums"
                        style={{ color: "var(--water)" }}
                      >
                        {totalLiterActive.toFixed(2)} L
                      </strong>
                    </div>
                  </div>

                  {/* Fokus Utama: Petak Sedang Menyiram / Terpilih */}
                  {devices.length === 0 ? (
                    <div
                      className="rounded-xl border border-dashed p-8 text-center text-sm"
                      style={{
                        backgroundColor: "var(--card)",
                        borderColor: "var(--border)",
                        color: "var(--text-muted)",
                      }}
                    >
                      Belum ada petak terdaftar. Tambahkan petak di menu{" "}
                      <strong>Petak &amp; Pengelola</strong>.
                    </div>
                  ) : (
                    focusDevice && (() => {
                      const online = isDeviceOnline(focusDevice.last_seen_at);
                      const isIrrigating = online && focusDevice.is_valve_open;
                      return (
                        <motion.section
                          initial={
                            initialAnimatedRef.current || prefersReduced
                              ? false
                              : { opacity: 0, y: 10 }
                          }
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            duration: MOTION_DURATION.transition,
                            ease: MOTION_EASE_OUT,
                          }}
                          className="rounded-xl border p-4 sm:p-5 space-y-4"
                          style={{
                            backgroundColor: "var(--card)",
                            borderColor: isIrrigating
                              ? "var(--primary)"
                              : "var(--border)",
                          }}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <p
                                className="text-[11px] font-semibold uppercase tracking-wider"
                                style={{
                                  color: isIrrigating
                                    ? "var(--primary)"
                                    : "var(--text-muted)",
                                }}
                              >
                                {isIrrigating
                                  ? "Sedang Menyiram"
                                  : "Fokus Petak"}
                              </p>
                              <h2 className="font-display text-xl font-bold mt-0.5">
                                {focusDevice.name}
                              </h2>
                              <p
                                className="text-xs"
                                style={{ color: "var(--text-muted)" }}
                              >
                                {focusDevice.id}
                                {focusDevice.owner_name
                                  ? ` • ${focusDevice.owner_name}`
                                  : ""}
                              </p>
                            </div>

                            <div className="flex items-center gap-2">
                              <OnlineBadge online={online} />
                              <ValveStatusBadge
                                online={online}
                                isOpen={focusDevice.is_valve_open}
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-3">
                            <div
                              className="rounded-lg border p-3"
                              style={{
                                backgroundColor: "var(--bg-subtle)",
                                borderColor: "var(--border)",
                              }}
                            >
                              <p
                                className="text-xs"
                                style={{ color: "var(--text-muted)" }}
                              >
                                Debit aliran
                              </p>
                              <p
                                className="font-display text-2xl sm:text-3xl font-bold mt-1"
                                style={{ color: "var(--water)" }}
                              >
                                <AnimatedNumber
                                  value={focusDevice.last_flow_lpm}
                                />{" "}
                                <span className="text-sm font-normal">
                                  L/mnt
                                </span>
                              </p>
                            </div>

                            <div
                              className="rounded-lg border p-3"
                              style={{
                                backgroundColor: "var(--bg-subtle)",
                                borderColor: "var(--border)",
                              }}
                            >
                              <p
                                className="text-xs"
                                style={{ color: "var(--text-muted)" }}
                              >
                                Terkirim sesi ini
                              </p>
                              <p
                                className="font-display text-2xl sm:text-3xl font-bold mt-1"
                                style={{ color: "var(--text)" }}
                              >
                                <AnimatedNumber
                                  value={focusDevice.last_session_liter}
                                />{" "}
                                <span className="text-sm font-normal">L</span>
                              </p>
                            </div>
                          </div>

                          <VolumeProgress
                            actual={focusDevice.last_session_liter}
                            target={focusDevice.last_target_liter}
                          />

                          {trackedCmd &&
                            trackedCmd.deviceId === focusDevice.id && (
                              <CommandStepper
                                phase={trackedCmd.phase}
                                deviceId={trackedCmd.deviceId}
                              />
                            )}

                          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                            <span
                              className="text-xs"
                              style={{ color: "var(--text-muted)" }}
                            >
                              Pembaruan terakhir:{" "}
                              {formatTime(focusDevice.last_seen_at)}
                            </span>

                            <button
                              type="button"
                              disabled={sending}
                              onClick={() =>
                                sendCommand(focusDevice.id, "stop")
                              }
                              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold active:scale-[0.98] disabled:opacity-60 cursor-pointer"
                              style={{
                                backgroundColor: "var(--danger)",
                                color: "var(--danger-fg)",
                              }}
                            >
                              <OctagonAlert className="h-4 w-4" />
                              Stop Darurat
                            </button>
                          </div>
                        </motion.section>
                      );
                    })()
                  )}

                  {/* Petak Lainnya (Sekunder, Ringkas) */}
                  {otherDevices.length > 0 && (
                    <section className="space-y-2.5">
                      <h3
                        className="text-xs font-semibold uppercase tracking-wider"
                        style={{ color: "var(--text-muted)" }}
                      >
                        Petak Lainnya
                      </h3>
                      <div className="grid gap-3 sm:grid-cols-2">
                        {otherDevices.map((d, idx) => {
                          const online = isDeviceOnline(d.last_seen_at);
                          const isSelected = d.id === selectedDeviceId;
                          return (
                            <motion.button
                              key={d.id}
                              type="button"
                              onClick={() => {
                                setSelectedDeviceId(d.id);
                                setTargetInput(String(d.last_target_liter));
                              }}
                              initial={
                                initialAnimatedRef.current || prefersReduced
                                  ? false
                                  : { opacity: 0, y: 8 }
                              }
                              animate={{ opacity: 1, y: 0 }}
                              transition={{
                                duration: MOTION_DURATION.transition,
                                delay: getStaggerDelay(idx + 1),
                                ease: MOTION_EASE_OUT,
                              }}
                              whileTap={
                                prefersReduced ? undefined : { scale: 0.98 }
                              }
                              className="text-left rounded-xl border p-3.5 space-y-2.5 cursor-pointer"
                              style={{
                                backgroundColor: "var(--card)",
                                borderColor: isSelected
                                  ? "var(--primary)"
                                  : "var(--border)",
                              }}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <p className="font-display font-bold text-sm">
                                    {d.name}
                                  </p>
                                  <p
                                    className="text-xs"
                                    style={{ color: "var(--text-muted)" }}
                                  >
                                    {d.owner_name || d.id}
                                  </p>
                                </div>
                                <ValveStatusBadge
                                  online={online}
                                  isOpen={d.is_valve_open}
                                />
                              </div>

                              <div className="flex items-center justify-between text-xs tabular-nums">
                                <span style={{ color: "var(--water)" }}>
                                  {d.last_flow_lpm.toFixed(2)} L/mnt
                                </span>
                                <span style={{ color: "var(--text)" }}>
                                  {d.last_session_liter.toFixed(2)} /{" "}
                                  {d.last_target_liter.toFixed(2)} L
                                </span>
                              </div>
                            </motion.button>
                          );
                        })}
                      </div>
                    </section>
                  )}

                  {/* Form Kontrol Valve */}
                  <section
                    className="rounded-xl border p-4 sm:p-5 space-y-3"
                    style={{
                      backgroundColor: "var(--card)",
                      borderColor: "var(--border)",
                    }}
                  >
                    <h3 className="font-display text-base font-bold">
                      Kirim Perintah Valve
                    </h3>
                    <form
                      onSubmit={handleOpenSubmit}
                      className="grid gap-3 sm:grid-cols-4 sm:items-end"
                    >
                      <div>
                        <label
                          htmlFor="select-petak"
                          className="block text-xs font-medium mb-1"
                          style={{ color: "var(--text-muted)" }}
                        >
                          Petak
                        </label>
                        <select
                          id="select-petak"
                          value={selectedDeviceId}
                          onChange={(e) => setSelectedDeviceId(e.target.value)}
                          className="w-full min-h-[44px] rounded-lg border px-3 text-sm"
                          style={{
                            backgroundColor: "var(--card)",
                            borderColor: "var(--border)",
                            color: "var(--text)",
                          }}
                        >
                          {devices.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name} ({d.id})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="target-liter"
                          className="block text-xs font-medium mb-1"
                          style={{ color: "var(--text-muted)" }}
                        >
                          Target Liter
                        </label>
                        <input
                          id="target-liter"
                          type="number"
                          step="0.1"
                          min="0.1"
                          max="10000"
                          value={targetInput}
                          onChange={(e) => setTargetInput(e.target.value)}
                          className="w-full min-h-[44px] rounded-lg border px-3 text-sm tabular-nums"
                          style={{
                            backgroundColor: "var(--card)",
                            borderColor: "var(--border)",
                            color: "var(--text)",
                          }}
                        />
                      </div>

                      <motion.button
                        type="submit"
                        disabled={sending}
                        whileTap={prefersReduced ? undefined : { scale: 0.98 }}
                        transition={{ duration: MOTION_DURATION.micro }}
                        className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold disabled:opacity-60 cursor-pointer"
                        style={{
                          backgroundColor: "var(--primary)",
                          color: "var(--primary-fg)",
                        }}
                      >
                        {sending ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Play className="h-4 w-4" />
                        )}
                        {sending ? "Mengirim..." : "Buka Valve"}
                      </motion.button>

                      <button
                        type="button"
                        disabled={sending}
                        onClick={() => sendCommand(selectedDeviceId, "stop")}
                        className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold active:scale-[0.98] disabled:opacity-60 cursor-pointer"
                        style={{
                          backgroundColor: "var(--danger)",
                          color: "var(--danger-fg)",
                        }}
                      >
                        <OctagonAlert className="h-4 w-4" />
                        Stop Darurat
                      </button>
                    </form>

                    {!selectedDeviceOnline && selectedDevice && (
                      <p
                        className="text-xs font-medium flex items-center gap-1.5"
                        style={{ color: "var(--amber)" }}
                      >
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        Perangkat {selectedDeviceId} sedang offline. Perintah buka
                        valve tidak bisa terkirim sampai ESP32 menyala.
                      </p>
                    )}
                  </section>

                  {/* Grafik Riwayat */}
                  <section
                    className="rounded-xl border p-4 sm:p-5 space-y-3"
                    style={{
                      backgroundColor: "var(--card)",
                      borderColor: "var(--border)",
                    }}
                  >
                    <h3 className="font-display text-base font-bold">
                      Grafik Riwayat ({selectedDeviceId})
                    </h3>
                    <HistoryChart
                      readings={readings}
                      selectedDeviceId={selectedDeviceId}
                    />
                  </section>
                </>
              )}

              {/* TAB 2: PEMERATAAN AIR */}
              {activeTab === "equalization" && (
                <section
                  className="rounded-xl border p-4 sm:p-5 space-y-4"
                  style={{
                    backgroundColor: "var(--card)",
                    borderColor: "var(--border)",
                  }}
                >
                  <div>
                    <h2 className="font-display text-lg font-bold">
                      Pemerataan Air Antar Petak
                    </h2>
                    <p
                      className="text-xs mt-0.5"
                      style={{ color: "var(--text-muted)" }}
                    >
                      Perbandingan liter aktual terhadap target untuk memastikan
                      distribusi merata.
                    </p>
                  </div>

                  {devices.length === 0 ? (
                    <p
                      className="text-sm py-4"
                      style={{ color: "var(--text-muted)" }}
                    >
                      Belum ada data petak.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead>
                          <tr
                            className="border-b text-xs uppercase"
                            style={{
                              borderColor: "var(--border)",
                              color: "var(--text-muted)",
                            }}
                          >
                            <th className="py-2.5 pr-3">Petak</th>
                            <th className="py-2.5 pr-3">Pengelola</th>
                            <th className="py-2.5 pr-3">Target (L)</th>
                            <th className="py-2.5 pr-3">Aktual (L)</th>
                            <th className="py-2.5">Selisih (%)</th>
                          </tr>
                        </thead>
                        <tbody
                          className="divide-y"
                          style={{ borderColor: "var(--border)" }}
                        >
                          {devices.map((d) => {
                            const over =
                              d.last_target_liter > 0 &&
                              d.last_session_liter > d.last_target_liter;
                            return (
                              <tr key={d.id}>
                                <td className="py-3 pr-3 font-semibold">
                                  {d.name}
                                </td>
                                <td
                                  className="py-3 pr-3"
                                  style={{ color: "var(--text-muted)" }}
                                >
                                  {d.owner_name || "-"}
                                </td>
                                <td className="py-3 pr-3 tabular-nums">
                                  {d.last_target_liter.toFixed(2)}
                                </td>
                                <td
                                  className="py-3 pr-3 font-semibold tabular-nums"
                                  style={{ color: "var(--water)" }}
                                >
                                  {d.last_session_liter.toFixed(2)}
                                </td>
                                <td
                                  className="py-3 font-semibold tabular-nums"
                                  style={{
                                    color: over
                                      ? "var(--amber)"
                                      : "var(--primary)",
                                  }}
                                >
                                  {calcDiffPercent(
                                    d.last_session_liter,
                                    d.last_target_liter
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              )}

              {/* TAB 3: RIWAYAT SESI */}
              {activeTab === "history" && (
                <section
                  className="rounded-xl border p-4 sm:p-5 space-y-4"
                  style={{
                    backgroundColor: "var(--card)",
                    borderColor: "var(--border)",
                  }}
                >
                  <h2 className="font-display text-lg font-bold">
                    Riwayat Sesi Terakhir
                  </h2>
                  {sessions.length === 0 ? (
                    <p
                      className="text-sm py-4"
                      style={{ color: "var(--text-muted)" }}
                    >
                      Belum ada riwayat sesi penyiraman.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs sm:text-sm">
                        <thead>
                          <tr
                            className="border-b text-xs uppercase"
                            style={{
                              borderColor: "var(--border)",
                              color: "var(--text-muted)",
                            }}
                          >
                            <th className="py-2.5 pr-3">Petak</th>
                            <th className="py-2.5 pr-3">Mulai</th>
                            <th className="py-2.5 pr-3">Target / Aktual</th>
                            <th className="py-2.5 pr-3">Selisih</th>
                            <th className="py-2.5">Alasan Berhenti</th>
                          </tr>
                        </thead>
                        <tbody
                          className="divide-y"
                          style={{ borderColor: "var(--border)" }}
                        >
                          {sessions.map((s) => (
                            <tr key={s.id}>
                              <td className="py-2.5 pr-3 font-semibold">
                                {s.device_id}
                              </td>
                              <td
                                className="py-2.5 pr-3 tabular-nums"
                                style={{ color: "var(--text-muted)" }}
                              >
                                {formatTime(s.started_at)}
                              </td>
                              <td className="py-2.5 pr-3 tabular-nums">
                                {s.target_liter.toFixed(2)} L /{" "}
                                <strong style={{ color: "var(--water)" }}>
                                  {s.actual_liter.toFixed(2)} L
                                </strong>
                              </td>
                              <td className="py-2.5 pr-3 tabular-nums">
                                {calcDiffPercent(
                                  s.actual_liter,
                                  s.target_liter
                                )}
                              </td>
                              <td className="py-2.5">
                                <span
                                  className="inline-block rounded-md border px-2 py-0.5 text-xs font-medium"
                                  style={{
                                    backgroundColor: "var(--bg-subtle)",
                                    borderColor: "var(--border)",
                                  }}
                                >
                                  {s.status === "active"
                                    ? "BERJALAN"
                                    : s.stop_reason ?? "SELESAI"}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              )}

              {/* TAB 4: PEMAKAIAN */}
              {activeTab === "usage" && (
                <section
                  className="rounded-xl border p-4 sm:p-5 space-y-4"
                  style={{
                    backgroundColor: "var(--card)",
                    borderColor: "var(--border)",
                  }}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                      <h2 className="font-display text-lg font-bold">
                        Pemakaian Air per Petak
                      </h2>
                      <p
                        className="text-xs mt-0.5"
                        style={{ color: "var(--text-muted)" }}
                      >
                        Rekap otomatis dari sesi penyiraman (data IoT). Sesi aktif
                        tidak dihitung sebagai selesai.
                      </p>
                    </div>
                    <div className="w-full sm:w-auto">
                      <label
                        htmlFor="usage-month"
                        className="block text-xs font-medium mb-1"
                        style={{ color: "var(--text-muted)" }}
                      >
                        Periode Bulan
                      </label>
                      <input
                        id="usage-month"
                        type="month"
                        value={usageMonth}
                        onChange={(e) => setUsageMonth(e.target.value)}
                        className="w-full sm:w-44 min-h-[44px] rounded-lg border px-3 py-2 text-sm"
                        style={{
                          backgroundColor: "var(--card)",
                          borderColor: "var(--border)",
                          color: "var(--text)",
                        }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    <div
                      className="rounded-lg border p-3"
                      style={{ borderColor: "var(--border)", backgroundColor: "var(--bg-subtle)" }}
                    >
                      <p className="text-[11px] font-medium" style={{ color: "var(--text-muted)" }}>
                        Sesi Selesai
                      </p>
                      <p className="mt-1 text-lg font-bold tabular-nums" style={{ color: "var(--text)" }}>
                        {usageTotals.sessionCount}
                      </p>
                    </div>
                    <div
                      className="rounded-lg border p-3"
                      style={{ borderColor: "var(--border)", backgroundColor: "var(--bg-subtle)" }}
                    >
                      <p className="text-[11px] font-medium" style={{ color: "var(--text-muted)" }}>
                        Total Pemakaian
                      </p>
                      <p className="mt-1 text-lg font-bold tabular-nums" style={{ color: "var(--water)" }}>
                        {usageTotals.totalActual.toFixed(2)} L
                      </p>
                    </div>
                    <div
                      className="rounded-lg border p-3"
                      style={{ borderColor: "var(--border)", backgroundColor: "var(--bg-subtle)" }}
                    >
                      <p className="text-[11px] font-medium" style={{ color: "var(--text-muted)" }}>
                        Total Target
                      </p>
                      <p className="mt-1 text-lg font-bold tabular-nums" style={{ color: "var(--text)" }}>
                        {usageTotals.totalTarget.toFixed(2)} L
                      </p>
                    </div>
                    <div
                      className="rounded-lg border p-3"
                      style={{ borderColor: "var(--border)", backgroundColor: "var(--bg-subtle)" }}
                    >
                      <p className="text-[11px] font-medium" style={{ color: "var(--text-muted)" }}>
                        Selisih Total
                      </p>
                      <p className="mt-1 text-lg font-bold tabular-nums" style={{ color: "var(--text)" }}>
                        {usageTotals.diffPercent}
                      </p>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs sm:text-sm">
                      <thead>
                        <tr
                          className="border-b text-xs uppercase"
                          style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
                        >
                          <th className="py-2.5 pr-3">Petak</th>
                          <th className="py-2.5 pr-3">Pengelola</th>
                          <th className="py-2.5 pr-3">Sesi Selesai</th>
                          <th className="py-2.5 pr-3">Target (L)</th>
                          <th className="py-2.5 pr-3">Aktual (L)</th>
                          <th className="py-2.5 pr-3">Rata-rata/Sesi</th>
                          <th className="py-2.5 pr-3">Selisih</th>
                          <th className="py-2.5 pr-3">Terakhir Siram</th>
                          <th className="py-2.5">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y" style={{ borderColor: "var(--border)" }}>
                        {usageRows.map((row) => (
                          <tr key={row.deviceId}>
                            <td className="py-2.5 pr-3">
                              <p className="font-semibold" style={{ color: "var(--text)" }}>
                                {row.deviceName}
                              </p>
                              <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                                {row.deviceId}
                              </p>
                            </td>
                            <td className="py-2.5 pr-3">{row.ownerName}</td>
                            <td className="py-2.5 pr-3 tabular-nums">
                              {row.sessionCount}
                              {row.activeCount > 0 && (
                                <span
                                  className="ml-1.5 inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold"
                                  style={{ backgroundColor: "var(--water-soft)", color: "var(--water)" }}
                                >
                                  {row.activeCount} aktif
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 pr-3 tabular-nums">{row.totalTarget.toFixed(2)}</td>
                            <td className="py-2.5 pr-3 tabular-nums font-semibold" style={{ color: "var(--water)" }}>
                              {row.totalActual.toFixed(2)}
                            </td>
                            <td className="py-2.5 pr-3 tabular-nums">{row.avgActual.toFixed(2)}</td>
                            <td className="py-2.5 pr-3 tabular-nums">{row.diffPercent}</td>
                            <td className="py-2.5 pr-3 tabular-nums" style={{ color: "var(--text-muted)" }}>
                              {formatTime(row.lastWatering)}
                            </td>
                            <td className="py-2.5">
                              <span
                                className="inline-block rounded-md border px-2 py-0.5 text-xs font-medium"
                                style={{
                                  backgroundColor: row.isOnline ? "var(--teal-soft)" : "var(--bg-subtle)",
                                  borderColor: row.isOnline ? "var(--teal)" : "var(--border)",
                                  color: row.isOnline ? "var(--teal)" : "var(--text-muted)",
                                }}
                              >
                                {row.isOnline ? "ONLINE" : "OFFLINE"}
                              </span>
                            </td>
                          </tr>
                        ))}
                        {usageRows.length === 0 && (
                          <tr>
                            <td colSpan={9} className="py-4 text-sm" style={{ color: "var(--text-muted)" }}>
                              Belum ada data petak.
                            </td>
                          </tr>
                        )}
                      </tbody>
                      <tfoot>
                        <tr
                          className="border-t font-semibold"
                          style={{ borderColor: "var(--border)", backgroundColor: "var(--bg-subtle)" }}
                        >
                          <td className="py-2.5 pr-3" colSpan={2}>
                            Total ({usageMonth || "-"})
                          </td>
                          <td className="py-2.5 pr-3 tabular-nums">
                            {usageTotals.sessionCount}
                            {usageTotals.activeCount > 0 && (
                              <span className="ml-1 text-[11px] font-normal" style={{ color: "var(--text-muted)" }}>
                                (+{usageTotals.activeCount} aktif)
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 pr-3 tabular-nums">{usageTotals.totalTarget.toFixed(2)}</td>
                          <td className="py-2.5 pr-3 tabular-nums" style={{ color: "var(--water)" }}>
                            {usageTotals.totalActual.toFixed(2)}
                          </td>
                          <td className="py-2.5 pr-3 tabular-nums">{usageTotals.avgActual.toFixed(2)}</td>
                          <td className="py-2.5 pr-3 tabular-nums">{usageTotals.diffPercent}</td>
                          <td className="py-2.5 pr-3" />
                          <td className="py-2.5" />
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </section>
              )}

              {/* TAB 5: KELOLA PETAK & PENGELOLA */}
              {activeTab === "manage" && (
                <div className="space-y-5">
                  <section
                    className="rounded-xl border p-4 sm:p-5 space-y-3"
                    style={{
                      backgroundColor: "var(--card)",
                      borderColor: "var(--border)",
                    }}
                  >
                    <div>
                      <h2 className="font-display text-base font-bold">
                        Tambah Petak &amp; Pengelola
                      </h2>
                      <p
                        className="text-xs mt-0.5"
                        style={{ color: "var(--text-muted)" }}
                      >
                        Samakan ID Petak (misal <code>petak-2</code>) dengan{" "}
                        <code>DEVICE_ID</code> pada firmware ESP32.
                      </p>
                    </div>
                    <form
                      onSubmit={handleCreateDevice}
                      className="grid gap-3 sm:grid-cols-5 sm:items-end"
                    >
                      <div>
                        <label
                          className="block text-xs font-medium mb-1"
                          style={{ color: "var(--text-muted)" }}
                        >
                          ID Petak
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="petak-2"
                          value={newId}
                          onChange={(e) => setNewId(e.target.value)}
                          className="w-full min-h-[44px] rounded-lg border px-3 text-sm"
                          style={{
                            backgroundColor: "var(--card)",
                            borderColor: "var(--border)",
                            color: "var(--text)",
                          }}
                        />
                      </div>
                      <div>
                        <label
                          className="block text-xs font-medium mb-1"
                          style={{ color: "var(--text-muted)" }}
                        >
                          Nama Petak
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="Petak 2"
                          value={newName}
                          onChange={(e) => setNewName(e.target.value)}
                          className="w-full min-h-[44px] rounded-lg border px-3 text-sm"
                          style={{
                            backgroundColor: "var(--card)",
                            borderColor: "var(--border)",
                            color: "var(--text)",
                          }}
                        />
                      </div>
                      <div>
                        <label
                          className="block text-xs font-medium mb-1"
                          style={{ color: "var(--text-muted)" }}
                        >
                          Pengelola / Petani
                        </label>
                        <input
                          type="text"
                          placeholder="Pak Budi"
                          value={newOwner}
                          onChange={(e) => setNewOwner(e.target.value)}
                          className="w-full min-h-[44px] rounded-lg border px-3 text-sm"
                          style={{
                            backgroundColor: "var(--card)",
                            borderColor: "var(--border)",
                            color: "var(--text)",
                          }}
                        />
                      </div>
                      <div>
                        <label
                          className="block text-xs font-medium mb-1"
                          style={{ color: "var(--text-muted)" }}
                        >
                          Target (L)
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          min="0.1"
                          value={newTarget}
                          onChange={(e) => setNewTarget(e.target.value)}
                          className="w-full min-h-[44px] rounded-lg border px-3 text-sm tabular-nums"
                          style={{
                            backgroundColor: "var(--card)",
                            borderColor: "var(--border)",
                            color: "var(--text)",
                          }}
                        />
                      </div>
                      <motion.button
                        type="submit"
                        disabled={savingDevice}
                        whileTap={prefersReduced ? undefined : { scale: 0.98 }}
                        className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg px-4 text-sm font-semibold disabled:opacity-60 cursor-pointer"
                        style={{
                          backgroundColor: "var(--primary)",
                          color: "var(--primary-fg)",
                        }}
                      >
                        <Plus className="h-4 w-4" />
                        Tambah
                      </motion.button>
                    </form>
                  </section>

                  <section
                    className="rounded-xl border p-4 sm:p-5 space-y-3"
                    style={{
                      backgroundColor: "var(--card)",
                      borderColor: "var(--border)",
                    }}
                  >
                    <h2 className="font-display text-base font-bold">
                      Daftar Petak &amp; Pengelola
                    </h2>
                    <div className="space-y-2.5">
                      {devices.map((d) => (
                        <div
                          key={d.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3.5 py-3"
                          style={{
                            backgroundColor: "var(--bg-subtle)",
                            borderColor: "var(--border)",
                          }}
                        >
                          <div>
                            <p className="font-semibold text-sm">
                              {d.name}{" "}
                              <span
                                className="text-xs font-normal"
                                style={{ color: "var(--text-muted)" }}
                              >
                                ({d.id})
                              </span>
                            </p>
                            <p
                              className="text-xs mt-0.5 tabular-nums"
                              style={{ color: "var(--text-muted)" }}
                            >
                              Pengelola: {d.owner_name || "-"} • Target:{" "}
                              {d.last_target_liter} L
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => startEditDevice(d)}
                              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg border px-3 text-xs font-medium cursor-pointer"
                              style={{
                                backgroundColor: "var(--card)",
                                borderColor: "var(--border)",
                                color: "var(--text)",
                              }}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={savingDevice}
                              onClick={() => handleDeleteDevice(d)}
                              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg border px-3 text-xs font-medium disabled:opacity-60 cursor-pointer"
                              style={{
                                backgroundColor: "var(--danger-soft)",
                                borderColor: "var(--danger)",
                                color: "var(--danger)",
                              }}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Hapus
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {editingDevice && (
                      <form
                        onSubmit={handleUpdateDevice}
                        className="mt-4 rounded-xl border p-4 space-y-3"
                        style={{
                          backgroundColor: "var(--bg-subtle)",
                          borderColor: "var(--primary)",
                        }}
                      >
                        <p className="text-sm font-bold">
                          Edit {editingDevice.id}
                        </p>
                        <div className="grid gap-3 sm:grid-cols-3">
                          <input
                            type="text"
                            required
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            placeholder="Nama Petak"
                            className="min-h-[44px] rounded-lg border px-3 text-sm"
                            style={{
                              backgroundColor: "var(--card)",
                              borderColor: "var(--border)",
                              color: "var(--text)",
                            }}
                          />
                          <input
                            type="text"
                            value={editOwner}
                            onChange={(e) => setEditOwner(e.target.value)}
                            placeholder="Nama Pengelola"
                            className="min-h-[44px] rounded-lg border px-3 text-sm"
                            style={{
                              backgroundColor: "var(--card)",
                              borderColor: "var(--border)",
                              color: "var(--text)",
                            }}
                          />
                          <input
                            type="number"
                            step="0.1"
                            min="0.1"
                            value={editTarget}
                            onChange={(e) => setEditTarget(e.target.value)}
                            placeholder="Target (L)"
                            className="min-h-[44px] rounded-lg border px-3 text-sm tabular-nums"
                            style={{
                              backgroundColor: "var(--card)",
                              borderColor: "var(--border)",
                              color: "var(--text)",
                            }}
                          />
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="submit"
                            disabled={savingDevice}
                            className="min-h-[44px] rounded-lg px-4 text-xs font-semibold cursor-pointer"
                            style={{
                              backgroundColor: "var(--primary)",
                              color: "var(--primary-fg)",
                            }}
                          >
                            Simpan
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingDevice(null)}
                            className="min-h-[44px] rounded-lg border px-4 text-xs font-medium cursor-pointer"
                            style={{
                              backgroundColor: "var(--card)",
                              borderColor: "var(--border)",
                              color: "var(--text)",
                            }}
                          >
                            Batal
                          </button>
                        </div>
                      </form>
                    )}
                  </section>
                </div>
              )}
            </motion.div>
          )}
        </main>
      </div>

      {/* Bottom Navigation Bar untuk HP */}
      <nav
        aria-label="Navigasi bawah"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t grid grid-cols-4"
        style={{
          backgroundColor: "var(--card)",
          borderColor: "var(--border)",
        }}
      >
        {navItems.map((item) => {
          const active = activeTab === item.id;
          const Icon = item.Icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className="relative min-h-[56px] flex flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium cursor-pointer"
              style={{
                color: active ? "var(--primary)" : "var(--text-muted)",
              }}
            >
              {active && (
                <motion.span
                  layoutId="bottomNavActive"
                  transition={{
                    duration: MOTION_DURATION.transition,
                    ease: MOTION_EASE_OUT,
                  }}
                  className="absolute top-0 inset-x-3 h-0.5 rounded-full"
                  style={{ backgroundColor: "var(--primary)" }}
                />
              )}
              <Icon className="h-4 w-4" />
              <span className="truncate max-w-full">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
