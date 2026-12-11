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
  LogOut,
  Moon,
  Pencil,
  Plus,
  RefreshCw,
  Scale,
  Sprout,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type {
  Alert,
  AlertType,
  DecisionLog,
  Device,
  IrrigationPlan,
  IrrigationSession,
  Reading,
} from "@/lib/types";
import { calcDiffPercent, formatTime } from "@/lib/format";
import { ALERT_LABEL } from "@/lib/irrigation/labels";
import { isDeviceOnline } from "@/lib/device";
import {
  MOTION_DURATION,
  MOTION_EASE_OUT,
} from "@/lib/design-tokens";
import { HistoryChart } from "./HistoryChart";
import { OverviewTab } from "./OverviewTab";
import { PlanLogPanel } from "./PlanLogPanel";
import { SchedulePanel } from "./SchedulePanel";
import { type CommandPhase } from "./ui/CommandStepper";
import { DashboardSkeleton } from "./ui/DashboardSkeleton";
import { Toast, type ToastMessage } from "./ui/Toast";

interface DashboardClientProps {
  initialDevices: Device[];
  initialSessions: IrrigationSession[];
  initialReadings: Reading[];
  initialPlans: IrrigationPlan[];
  initialAlerts: Alert[];
  initialDecisionLogs: DecisionLog[];
  initialToday: string;
  userEmail: string;
}

type NavTab = "overview" | "equalization" | "history" | "usage" | "manage";
type ControlMode = "manual" | "auto";

export function DashboardClient({
  initialDevices,
  initialSessions,
  initialReadings,
  initialPlans,
  initialAlerts,
  initialDecisionLogs,
  initialToday,
  userEmail,
}: DashboardClientProps) {
  const router = useRouter();
  const prefersReduced = useReducedMotion();

  const [devices, setDevices] = useState<Device[]>(initialDevices);
  const [sessions, setSessions] =
    useState<IrrigationSession[]>(initialSessions);
  const [readings, setReadings] = useState<Reading[]>(initialReadings);
  const [plans, setPlans] = useState<IrrigationPlan[]>(initialPlans);
  const [alerts, setAlerts] = useState<Alert[]>(initialAlerts);
  const [decisionLogs, setDecisionLogs] =
    useState<DecisionLog[]>(initialDecisionLogs);
  const [today, setToday] = useState<string>(initialToday);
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

  // Mode kontrol mengikuti kolom control_mode di server; perubahan optimistis
  // dilakukan dengan memperbarui state devices, bukan state terpisah.
  const [scheduleSaving, setScheduleSaving] = useState(false);
  const [staggering, setStaggering] = useState(false);
  const [skippingPlan, setSkippingPlan] = useState(false);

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

  // Pastikan fokus selalu menunjuk petak yang masih ada.
  useEffect(() => {
    if (devices.length === 0) return;
    if (!devices.some((d) => d.id === selectedDeviceId)) {
      const first = devices[0];
      setSelectedDeviceId(first.id);
      setTargetInput(String(first.last_target_liter));
    }
  }, [devices, selectedDeviceId]);

  async function changeControlMode(mode: ControlMode) {
    const deviceId = selectedDeviceId;
    const previous =
      devices.find((d) => d.id === deviceId)?.control_mode ?? "manual";

    setDevices((prev) =>
      prev.map((device) =>
        device.id === deviceId ? { ...device, control_mode: mode } : device
      )
    );

    try {
      const res = await fetch("/api/devices", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: deviceId, controlMode: mode }),
      });
      const json = await res.json();
      if (!res.ok) {
        setDevices((prev) =>
          prev.map((device) =>
            device.id === deviceId
              ? { ...device, control_mode: previous }
              : device
          )
        );
        showToast("err", json.error || "Gagal mengubah mode kontrol.");
        return;
      }

      showToast(
        "ok",
        mode === "auto"
          ? "Mode otomatis aktif. Pastikan jadwal di panel Jadwal Otomatis sudah dinyalakan."
          : "Mode manual aktif. Jadwal otomatis hari ini dibatalkan."
      );
      await refreshData(false);
    } catch {
      setDevices((prev) =>
        prev.map((device) =>
          device.id === deviceId
            ? { ...device, control_mode: previous }
            : device
        )
      );
      showToast("err", "Koneksi gagal saat mengubah mode kontrol.");
    }
  }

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
        setPlans(data.plans ?? []);
        setAlerts(data.alerts ?? []);
        setDecisionLogs(data.decisionLogs ?? []);
        if (typeof data.today === "string") setToday(data.today);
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
    const list: {
      id: string;
      title: string;
      detail: string;
      alertId?: string;
      severity?: Alert["severity"];
    }[] = [];

    // Alert dari server (belum dibaca).
    for (const alert of alerts) {
      const device = devices.find((d) => d.id === alert.device_id);
      list.push({
        id: `alert-${alert.id}`,
        alertId: alert.id,
        severity: alert.severity,
        title: `${device?.name ?? alert.device_id}: ${
          ALERT_LABEL[alert.type as AlertType] ?? alert.type
        }`,
        detail: alert.message,
      });
    }

    // Status offline real-time (belum tentu sudah menjadi alert server).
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
  }, [devices, sessions, alerts]);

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

  const selectedDevice = useMemo(
    () =>
      devices.find((device) => device.id === selectedDeviceId) ??
      devices[0] ??
      null,
    [devices, selectedDeviceId]
  );

  const selectedPlan = useMemo(
    () =>
      selectedDevice
        ? plans.find((plan) => plan.device_id === selectedDevice.id) ?? null
        : null,
    [plans, selectedDevice]
  );

  const controlMode: ControlMode = selectedDevice?.control_mode ?? "manual";

  // Remount panel jadwal hanya saat nilai dari server berubah, bukan tiap poll.
  const scheduleKey = selectedDevice
    ? [
        selectedDevice.id,
        selectedDevice.control_mode,
        selectedDevice.schedule_enabled ? "1" : "0",
        selectedDevice.schedule_time,
        selectedDevice.schedule_days.join(","),
        selectedDevice.base_target_liter,
        selectedDevice.daily_limit_liter ?? "",
        selectedDevice.compensation_enabled ? "1" : "0",
        selectedDevice.max_compensation_pct,
        selectedDevice.missed_tolerance_minutes,
        selectedDevice.stagger_minutes,
        selectedDevice.dosage_liter_per_m2 ?? "",
        selectedDevice.area_m2 ?? "",
        selectedDevice.plants_count ?? "",
        selectedDevice.liter_per_plant ?? "",
      ].join("|")
    : "";

  async function handleSaveSchedule(
    patch: Record<string, unknown>
  ): Promise<boolean> {
    if (!selectedDevice) return false;
    setScheduleSaving(true);
    try {
      const res = await fetch("/api/devices", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: selectedDevice.id, ...patch }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast("err", json.error || "Gagal menyimpan jadwal otomatis.");
        return false;
      }
      showToast("ok", "Jadwal otomatis disimpan.");
      await refreshData(false);
      return true;
    } catch {
      showToast("err", "Koneksi gagal saat menyimpan jadwal.");
      return false;
    } finally {
      setScheduleSaving(false);
    }
  }

  async function handleStagger(minutes: number): Promise<boolean> {
    setStaggering(true);
    try {
      const res = await fetch("/api/schedule/stagger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ staggerMinutes: minutes }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast("err", json.error || "Gagal meratakan jadwal.");
        return false;
      }
      showToast(
        "ok",
        `Jadwal ${json.devices?.length ?? 0} petak diratakan mulai ${
          json.anchorTime ?? "-"
        } WIB (jarak ${json.staggerMinutes ?? minutes} menit).`
      );
      await refreshData(false);
      return true;
    } catch {
      showToast("err", "Koneksi gagal saat meratakan jadwal.");
      return false;
    } finally {
      setStaggering(false);
    }
  }

  async function handleSkipPlan(): Promise<boolean> {
    if (!selectedDevice) return false;
    setSkippingPlan(true);
    try {
      const res = await fetch("/api/plan/skip", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId: selectedDevice.id }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast("err", json.error || "Gagal melewati sesi hari ini.");
        return false;
      }
      showToast("ok", `Sesi otomatis ${selectedDevice.name} hari ini dilewati.`);
      await refreshData(false);
      return true;
    } catch {
      showToast("err", "Koneksi gagal saat melewati sesi.");
      return false;
    } finally {
      setSkippingPlan(false);
    }
  }

  async function acknowledgeAlert(id?: string) {
    try {
      const res = await fetch("/api/alerts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(id ? { id } : { all: true }),
      });
      if (!res.ok) {
        const json = await res.json();
        showToast("err", json.error || "Gagal menandai alert.");
        return;
      }
      setAlerts((prev) =>
        id ? prev.filter((alert) => alert.id !== id) : []
      );
    } catch {
      showToast("err", "Koneksi gagal saat menandai alert.");
    }
  }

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

  function selectDevice(d: Device) {
    setSelectedDeviceId(d.id);
    setTargetInput(String(d.last_target_liter));
  }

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
                    <div className="mb-2 flex items-center justify-between gap-2 text-xs font-semibold">
                      <span>Notifikasi ({notifications.length})</span>
                      <div className="flex items-center gap-2">
                        {alerts.length > 0 && (
                          <button
                            type="button"
                            onClick={() => acknowledgeAlert()}
                            className="text-[11px] font-medium underline cursor-pointer"
                            style={{ color: "var(--text-muted)" }}
                          >
                            Tandai semua
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setNotifOpen(false)}
                          aria-label="Tutup panel notifikasi"
                          className="p-1 cursor-pointer"
                          style={{ color: "var(--text-muted)" }}
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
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
                            {n.alertId && (
                              <button
                                type="button"
                                onClick={() => acknowledgeAlert(n.alertId)}
                                className="mt-1 text-[11px] font-medium underline cursor-pointer"
                                style={{ color: "var(--text-muted)" }}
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
                <OverviewTab
                  devices={devices}
                  selectedDeviceId={selectedDeviceId}
                  targetInput={targetInput}
                  sending={sending}
                  trackedCmd={trackedCmd}
                  mode={controlMode}
                  onModeChange={changeControlMode}
                  onSelectDevice={selectDevice}
                  onTargetInputChange={setTargetInput}
                  onSubmitOpen={handleOpenSubmit}
                  onStop={(id) => sendCommand(id, "stop")}
                  prefersReduced={!!prefersReduced}
                  initialAnimatedRef={initialAnimatedRef}
                  schedulePanel={
                    selectedDevice ? (
                      <SchedulePanel
                        key={scheduleKey}
                        device={selectedDevice}
                        plan={selectedPlan}
                        today={today}
                        saving={scheduleSaving}
                        staggering={staggering}
                        skipping={skippingPlan}
                        onSave={handleSaveSchedule}
                        onStagger={handleStagger}
                        onSkip={handleSkipPlan}
                        showToast={showToast}
                      />
                    ) : null
                  }
                />
              )}

              {/* TAB 2: PEMERATAAN AIR */}
              {activeTab === "equalization" && (
                <div className="space-y-5">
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

                <PlanLogPanel
                  devices={devices}
                  plans={plans}
                  decisionLogs={decisionLogs}
                  today={today}
                />
                </div>
              )}

              {/* TAB 3: RIWAYAT SESI */}
              {activeTab === "history" && (
                <div className="space-y-5">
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

                <section
                  className="rounded-xl border p-4 sm:p-5 space-y-3"
                  style={{
                    backgroundColor: "var(--card)",
                    borderColor: "var(--border)",
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-base font-bold">
                        Grafik Debit &amp; Volume
                      </h3>
                      <p
                        className="text-xs"
                        style={{ color: "var(--text-muted)" }}
                      >
                        Pergerakan debit dan volume sesi per petak.
                      </p>
                    </div>
                    <select
                      value={selectedDeviceId}
                      onChange={(e) => setSelectedDeviceId(e.target.value)}
                      className="min-h-[40px] rounded-lg border px-3 text-sm"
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
                  <HistoryChart
                    readings={readings}
                    selectedDeviceId={selectedDeviceId}
                  />
                </section>
                </div>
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
