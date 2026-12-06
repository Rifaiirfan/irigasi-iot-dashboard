"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { Device, IrrigationSession, Reading } from "@/lib/types";
import { HistoryChart } from "./HistoryChart";

interface DashboardClientProps {
  initialDevices: Device[];
  initialSessions: IrrigationSession[];
  initialReadings: Reading[];
  userEmail: string;
}

type NavTab = "overview" | "equalization" | "history" | "manage";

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
    second: "2-digit",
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
  const [devices, setDevices] = useState<Device[]>(initialDevices);
  const [sessions, setSessions] =
    useState<IrrigationSession[]>(initialSessions);
  const [readings, setReadings] = useState<Reading[]>(initialReadings);

  const [activeTab, setActiveTab] = useState<NavTab>("overview");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(
    initialDevices[0]?.id ?? "petak-1"
  );
  const [targetInput, setTargetInput] = useState<string>(
    String(initialDevices[0]?.last_target_liter ?? 2)
  );
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // Form tambah / edit petak & pengguna petak
  const [newId, setNewId] = useState("");
  const [newName, setNewName] = useState("");
  const [newOwner, setNewOwner] = useState("");
  const [newTarget, setNewTarget] = useState("2");
  const [savingDevice, setSavingDevice] = useState(false);

  const [editingDevice, setEditingDevice] = useState<Device | null>(null);
  const [editName, setEditName] = useState("");
  const [editOwner, setEditOwner] = useState("");
  const [editTarget, setEditTarget] = useState("2");

  const refreshData = useCallback(async () => {
    try {
      const res = await fetch("/api/dashboard", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      setDevices(data.devices ?? []);
      setSessions(data.sessions ?? []);
      setReadings(data.readings ?? []);
    } catch {
      // Abaikan error jaringan sementara saat auto-refresh
    }
  }, [router]);

  useEffect(() => {
    const timer = setInterval(refreshData, 10_000);
    return () => clearInterval(timer);
  }, [refreshData]);

  // Notifikasi otomatis dari kejadian penting (no-flow, timeout, offline)
  const notifications = useMemo(() => {
    const list: { id: string; title: string; detail: string; level: "warn" | "info" }[] = [];
    for (const d of devices) {
      if (!isDeviceOnline(d.last_seen_at)) {
        list.push({
          id: `off-${d.id}`,
          title: `${d.name} Offline`,
          detail: d.last_seen_at
            ? `Terakhir aktif ${formatTime(d.last_seen_at)}`
            : "Belum pernah mengirim data",
          level: "warn",
        });
      }
    }
    for (const s of sessions.slice(0, 6)) {
      if (
        s.stop_reason === "TIDAK_ADA_ALIRAN" ||
        s.stop_reason === "BATAS_WAKTU_MAKSIMUM"
      ) {
        list.push({
          id: `sess-${s.id}`,
          title: `${s.device_id}: ${s.stop_reason}`,
          detail: `Berhenti di ${s.actual_liter.toFixed(2)} L (${formatTime(s.ended_at)})`,
          level: "warn",
        });
      }
    }
    return list;
  }, [devices, sessions]);

  async function sendCommand(
    deviceId: string,
    action: "open" | "stop",
    targetLiter?: number
  ) {
    setSending(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/command", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId, action, targetLiter }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "err",
          text: json.error || "Gagal mengirim perintah.",
        });
        return;
      }
      setFeedback({
        type: "ok",
        text:
          action === "open"
            ? `Perintah BUKA (${targetLiter} L) dikirim ke ${deviceId}. ESP32 mengambil dalam ≤10 detik.`
            : `Perintah STOP DARURAT dikirim ke ${deviceId}.`,
      });
      await refreshData();
    } catch {
      setFeedback({
        type: "err",
        text: "Koneksi gagal saat mengirim perintah.",
      });
    } finally {
      setSending(false);
    }
  }

  async function handleOpenSubmit(e: React.FormEvent) {
    e.preventDefault();
    const targetDevice = devices.find((d) => d.id === selectedDeviceId);
    if (!targetDevice || !isDeviceOnline(targetDevice.last_seen_at)) {
      setFeedback({
        type: "err",
        text: `Perintah buka valve tidak bisa terkirim: ${selectedDeviceId} sedang Offline / mati.`,
      });
      return;
    }
    const parsed = Number(targetInput);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setFeedback({
        type: "err",
        text: "Target liter harus berupa angka lebih dari 0.",
      });
      return;
    }
    await sendCommand(selectedDeviceId, "open", parsed);
  }

  async function handleCreateDevice(e: React.FormEvent) {
    e.preventDefault();
    setSavingDevice(true);
    setFeedback(null);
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
        setFeedback({ type: "err", text: json.error || "Gagal menambah petak." });
        return;
      }
      setNewId("");
      setNewName("");
      setNewOwner("");
      setNewTarget("2");
      setFeedback({ type: "ok", text: `Petak '${json.device.name}' berhasil ditambahkan.` });
      await refreshData();
    } catch {
      setFeedback({ type: "err", text: "Gagal terhubung ke server." });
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
    setFeedback(null);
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
        setFeedback({ type: "err", text: json.error || "Gagal memperbarui petak." });
        return;
      }
      setEditingDevice(null);
      setFeedback({ type: "ok", text: "Data petak & pengelola diperbarui." });
      await refreshData();
    } catch {
      setFeedback({ type: "err", text: "Gagal terhubung ke server." });
    } finally {
      setSavingDevice(false);
    }
  }

  async function handleDeleteDevice(d: Device) {
    if (
      !window.confirm(
        `Hapus petak "${d.name}" (${d.id}) beserta riwayatnya?`
      )
    ) {
      return;
    }
    setSavingDevice(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/devices?id=${encodeURIComponent(d.id)}`,
        { method: "DELETE" }
      );
      const json = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "err",
          text: json.error || "Gagal menghapus petak.",
        });
        return;
      }
      if (editingDevice?.id === d.id) {
        setEditingDevice(null);
      }
      setFeedback({
        type: "ok",
        text: `Petak '${d.name}' (${d.id}) berhasil dihapus.`,
      });
      await refreshData();
    } catch {
      setFeedback({ type: "err", text: "Gagal terhubung ke server." });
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

  const navItems: { id: NavTab; label: string; icon: string }[] = [
    { id: "overview", label: "Ringkasan & Kontrol", icon: "📊" },
    { id: "equalization", label: "Pemerataan Air", icon: "⚖️" },
    { id: "history", label: "Riwayat Sesi", icon: "🕒" },
    { id: "manage", label: "Petak & Pengelola", icon: "🌾" },
  ];

  const totalOnline = devices.filter((d) => isDeviceOnline(d.last_seen_at)).length;
  const totalOpen = devices.filter(
    (d) => isDeviceOnline(d.last_seen_at) && d.is_valve_open
  ).length;
  const selectedDevice = devices.find((d) => d.id === selectedDeviceId);
  const selectedDeviceOnline = selectedDevice
    ? isDeviceOnline(selectedDevice.last_seen_at)
    : false;
  const totalLiterActive = devices.reduce(
    (sum, d) => sum + d.last_session_liter,
    0
  );

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Navbar (HydroFlow Dark Glass) */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#07081f]/80 backdrop-blur-xl shadow-[0_8px_28px_rgba(0,0,0,0.35)]">
        <div className="flex items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              className="lg:hidden rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-sm text-slate-200 hover:border-sky-400"
              aria-label="Toggle menu"
            >
              ☰
            </button>
            <span className="text-lg font-extrabold tracking-wide text-white drop-shadow-[0_0_12px_rgba(52,133,253,0.45)]">
              Hydro<span className="text-sky-400">Flow</span>
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Lonceng Notifikasi */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                className="relative rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-sm text-slate-200 hover:border-sky-400/50 transition"
                aria-label="Notifikasi"
              >
                🔔
                {notifications.length > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-[10px] font-bold text-white">
                    {notifications.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-white/15 bg-[#0b0e2d]/95 backdrop-blur-xl p-3 shadow-2xl z-40">
                  <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-300">
                    <span>Notifikasi Sistem</span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-slate-400 hover:text-white"
                    >
                      ✕
                    </button>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="text-xs text-slate-400 py-2">
                      Semua perangkat & sesi normal.
                    </p>
                  ) : (
                    <ul className="space-y-2 max-h-64 overflow-y-auto">
                      {notifications.map((n) => (
                        <li
                          key={n.id}
                          className="rounded-xl border border-amber-400/20 bg-amber-500/10 p-2 text-xs"
                        >
                          <p className="font-semibold text-amber-200">{n.title}</p>
                          <p className="text-slate-300 mt-0.5">{n.detail}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={refreshData}
              className="hidden sm:inline-flex rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-400/50"
            >
              ↻ Refresh
            </button>

            <span className="hidden md:inline text-xs text-slate-400">
              {userEmail}
            </span>

            <button
              type="button"
              onClick={handleLogout}
              className="rounded-xl bg-white/10 border border-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500/20 hover:border-rose-400/40 transition"
            >
              Keluar
            </button>
          </div>
        </div>
      </header>

      <div className="flex flex-1 relative">
        {/* Sidebar Backdrop Mobile */}
        {sidebarOpen && (
          <div
            className="fixed inset-0 z-20 bg-black/60 lg:hidden"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {/* Sidebar */}
        <aside
          className={`fixed lg:static inset-y-0 left-0 z-30 w-64 border-r border-white/10 bg-[#080a28]/95 lg:bg-[#080a28]/60 backdrop-blur-xl p-4 transition-transform duration-200 ${
            sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
          }`}
        >
          <p className="px-3 mb-2 text-[10px] font-bold uppercase tracking-[0.2em] text-sky-400/70">
            Navigasi Utama
          </p>
          <nav className="space-y-1.5">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                    active
                      ? "bg-gradient-to-r from-[#3485FD]/30 to-violet-500/15 text-white border border-sky-400/30 shadow-[0_6px_18px_rgba(52,133,253,0.2)]"
                      : "text-slate-300 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <span>{item.icon}</span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="mt-8 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 text-xs text-slate-400">
            <p className="font-semibold text-slate-200 mb-1">Ringkas Sistem</p>
            <p>Petak Terdaftar: {devices.length}</p>
            <p>Perangkat Online: {totalOnline}</p>
            <p>Valve Terbuka: {totalOpen}</p>
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 p-4 sm:p-6 space-y-6 max-w-6xl w-full mx-auto">
          {feedback && (
            <div
              className={`rounded-2xl px-4 py-3 text-sm border backdrop-blur-md ${
                feedback.type === "ok"
                  ? "border-emerald-400/30 bg-emerald-500/15 text-emerald-200"
                  : "border-rose-400/30 bg-rose-500/15 text-rose-200"
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* TAB 1: RINGKASAN & KONTROL */}
          {activeTab === "overview" && (
            <>
              {/* Statistik Atas */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-xl p-4">
                  <p className="text-xs text-slate-400">Total Petak</p>
                  <p className="mt-1 text-2xl font-bold text-white">
                    {devices.length}
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-xl p-4">
                  <p className="text-xs text-slate-400">Perangkat Online</p>
                  <p className="mt-1 text-2xl font-bold text-sky-400">
                    {totalOnline} / {devices.length}
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-xl p-4">
                  <p className="text-xs text-slate-400">Valve Terbuka</p>
                  <p className="mt-1 text-2xl font-bold text-emerald-400">
                    {totalOpen}
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-xl p-4">
                  <p className="text-xs text-slate-400">Akumulasi Sesi</p>
                  <p className="mt-1 text-2xl font-bold text-violet-300">
                    {totalLiterActive.toFixed(2)} L
                  </p>
                </div>
              </div>

              {/* Kartu Tiap Petak */}
              <section>
                <h2 className="mb-3 text-xs font-bold uppercase tracking-[0.18em] text-sky-400/80">
                  Status Petak Lahan
                </h2>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {devices.map((d) => {
                    const online = isDeviceOnline(d.last_seen_at);
                    const pct =
                      d.last_target_liter > 0
                        ? Math.min(
                            100,
                            (d.last_session_liter / d.last_target_liter) * 100
                          )
                        : 0;
                    return (
                      <div
                        key={d.id}
                        className="rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-xl p-4 shadow-[0_16px_36px_rgba(2,6,23,0.45)] hover:border-sky-400/30 transition"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="font-bold text-white text-base">
                              {d.name}
                            </h3>
                            <p className="text-xs text-slate-400">
                              {d.id}
                              {d.owner_name ? ` • ${d.owner_name}` : ""}
                            </p>
                          </div>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                              online
                                ? "border-emerald-400/30 bg-emerald-500/15 text-emerald-300"
                                : "border-white/10 bg-white/5 text-slate-400"
                            }`}
                          >
                            {online ? "● Online" : "○ Offline"}
                          </span>
                        </div>

                        <div className="mt-4 grid grid-cols-2 gap-2.5 text-sm">
                          <div className="rounded-xl border border-white/10 bg-slate-950/40 p-2.5">
                            <p className="text-[11px] text-slate-400">
                              Status Valve
                            </p>
                            <p
                              className={`mt-0.5 font-bold ${
                                !online
                                  ? "text-slate-400"
                                  : d.is_valve_open
                                  ? "text-emerald-400"
                                  : "text-slate-300"
                              }`}
                            >
                              {!online
                                ? "OFF (Offline)"
                                : d.is_valve_open
                                ? "TERBUKA"
                                : "TERTUTUP"}
                            </p>
                          </div>
                          <div className="rounded-xl border border-white/10 bg-slate-950/40 p-2.5">
                            <p className="text-[11px] text-slate-400">Debit</p>
                            <p className="mt-0.5 font-bold text-sky-300">
                              {d.last_flow_lpm.toFixed(2)} L/mnt
                            </p>
                          </div>
                        </div>

                        <div className="mt-3.5">
                          <div className="flex justify-between text-xs text-slate-300 mb-1.5">
                            <span>Volume Sesi</span>
                            <span className="font-semibold text-white">
                              {d.last_session_liter.toFixed(2)} /{" "}
                              {d.last_target_liter.toFixed(2)} L
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                            <div
                              className="h-full bg-gradient-to-r from-[#3485FD] to-sky-400 transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>

                        <p className="mt-3 text-[11px] text-slate-500">
                          Terakhir kirim: {formatTime(d.last_seen_at)}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Kontrol & Stop Darurat */}
              <section className="rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-xl p-5 shadow-[0_16px_36px_rgba(2,6,23,0.45)]">
                <h2 className="mb-3 text-base font-bold text-white">
                  Kontrol Valve & Target Air
                </h2>
                <form
                  onSubmit={handleOpenSubmit}
                  className="grid gap-3 sm:grid-cols-4 sm:items-end"
                >
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Pilih Petak
                    </label>
                    <select
                      value={selectedDeviceId}
                      onChange={(e) => setSelectedDeviceId(e.target.value)}
                      className="w-full rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2.5 text-sm text-white"
                    >
                      {devices.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.id})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Target Liter
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0.1"
                      max="10000"
                      value={targetInput}
                      onChange={(e) => setTargetInput(e.target.value)}
                      className="w-full rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2.5 text-sm text-white"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={sending}
                    className="rounded-xl bg-gradient-to-r from-[#3485FD] to-sky-400 px-4 py-2.5 text-sm font-bold text-white shadow-[0_8px_20px_rgba(52,133,253,0.35)] hover:brightness-110 disabled:opacity-60"
                  >
                    {sending ? "Mengirim..." : "Buka Valve"}
                  </button>

                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => sendCommand(selectedDeviceId, "stop")}
                    className="rounded-xl bg-rose-600/90 border border-rose-400/30 px-4 py-2.5 text-sm font-bold text-white hover:bg-rose-500 disabled:opacity-60"
                  >
                    🛑 Stop Darurat
                  </button>
                </form>
                {!selectedDeviceOnline && (
                  <p className="mt-3 text-xs text-amber-300">
                    ⚠️ Perangkat <strong>{selectedDeviceId}</strong> sedang Offline / mati. Perintah buka valve tidak dapat terkirim sampai ESP32 menyala kembali.
                  </p>
                )}
              </section>

              {/* Grafik Riwayat */}
              <section className="rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-xl p-5 shadow-[0_16px_36px_rgba(2,6,23,0.45)]">
                <h2 className="mb-3 text-base font-bold text-white">
                  Grafik Riwayat ({selectedDeviceId})
                </h2>
                <HistoryChart
                  readings={readings}
                  selectedDeviceId={selectedDeviceId}
                />
              </section>
            </>
          )}

          {/* TAB 2: PEMERATAAN AIR */}
          {activeTab === "equalization" && (
            <section className="rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-xl p-5 shadow-[0_16px_36px_rgba(2,6,23,0.45)]">
              <h2 className="mb-1 text-base font-bold text-white">
                Perbandingan Pemerataan Antar Petak
              </h2>
              <p className="mb-4 text-xs text-slate-400">
                Memastikan setiap petak menerima volume air (liter) yang merata sesuai target.
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-white/10 text-xs uppercase text-slate-400">
                      <th className="py-2.5 pr-3">Petak</th>
                      <th className="py-2.5 pr-3">Pengelola</th>
                      <th className="py-2.5 pr-3">Target (L)</th>
                      <th className="py-2.5 pr-3">Aktual (L)</th>
                      <th className="py-2.5">Selisih (%)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {devices.map((d) => (
                      <tr key={d.id}>
                        <td className="py-3 pr-3 font-semibold text-white">
                          {d.name}
                        </td>
                        <td className="py-3 pr-3 text-slate-300">
                          {d.owner_name || "-"}
                        </td>
                        <td className="py-3 pr-3 text-slate-300">
                          {d.last_target_liter.toFixed(2)}
                        </td>
                        <td className="py-3 pr-3 font-bold text-sky-300">
                          {d.last_session_liter.toFixed(2)}
                        </td>
                        <td className="py-3 font-semibold text-emerald-300">
                          {calcDiffPercent(
                            d.last_session_liter,
                            d.last_target_liter
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* TAB 3: RIWAYAT SESI */}
          {activeTab === "history" && (
            <section className="rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-xl p-5 shadow-[0_16px_36px_rgba(2,6,23,0.45)]">
              <h2 className="mb-3 text-base font-bold text-white">
                Riwayat Sesi Terakhir
              </h2>
              {sessions.length === 0 ? (
                <p className="text-sm text-slate-400">Belum ada riwayat sesi.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-white/10 text-xs uppercase text-slate-400">
                        <th className="py-2.5 pr-3">Petak</th>
                        <th className="py-2.5 pr-3">Mulai</th>
                        <th className="py-2.5 pr-3">Target / Aktual</th>
                        <th className="py-2.5 pr-3">Selisih</th>
                        <th className="py-2.5">Alasan Berhenti</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {sessions.map((s) => (
                        <tr key={s.id}>
                          <td className="py-2.5 pr-3 font-semibold text-white">
                            {s.device_id}
                          </td>
                          <td className="py-2.5 pr-3 text-slate-400">
                            {formatTime(s.started_at)}
                          </td>
                          <td className="py-2.5 pr-3">
                            {s.target_liter.toFixed(2)} L /{" "}
                            <span className="font-bold text-sky-300">
                              {s.actual_liter.toFixed(2)} L
                            </span>
                          </td>
                          <td className="py-2.5 pr-3 text-slate-300">
                            {calcDiffPercent(s.actual_liter, s.target_liter)}
                          </td>
                          <td className="py-2.5">
                            <span className="rounded-lg border border-white/10 bg-white/10 px-2.5 py-0.5 text-xs font-medium text-slate-200">
                              {s.status === "active"
                                ? "SEDANG BERJALAN"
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

          {/* TAB 4: KELOLA PETAK & PENGELOLA */}
          {activeTab === "manage" && (
            <div className="space-y-6">
              <section className="rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-xl p-5">
                <h2 className="mb-1 text-base font-bold text-white">
                  Tambah Petak & Pengguna Baru
                </h2>
                <p className="mb-4 text-xs text-slate-400">
                  Samakan ID Petak (misal <code className="text-sky-300">petak-2</code>) dengan{" "}
                  <code className="text-sky-300">DEVICE_ID</code> di{" "}
                  <code className="text-sky-300">config.h</code> ESP32.
                </p>
                <form
                  onSubmit={handleCreateDevice}
                  className="grid gap-3 sm:grid-cols-5 sm:items-end"
                >
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">
                      ID Petak (ESP32)
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="petak-2"
                      value={newId}
                      onChange={(e) => setNewId(e.target.value)}
                      className="w-full rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">
                      Nama Petak
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Petak 2"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      className="w-full rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">
                      Pengelola / Petani
                    </label>
                    <input
                      type="text"
                      placeholder="Pak Budi"
                      value={newOwner}
                      onChange={(e) => setNewOwner(e.target.value)}
                      className="w-full rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">
                      Target Default (L)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0.1"
                      value={newTarget}
                      onChange={(e) => setNewTarget(e.target.value)}
                      className="w-full rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingDevice}
                    className="rounded-xl bg-gradient-to-r from-[#3485FD] to-sky-400 px-4 py-2 text-sm font-bold text-white hover:brightness-110 disabled:opacity-60"
                  >
                    + Tambah
                  </button>
                </form>
              </section>

              <section className="rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-xl p-5">
                <h2 className="mb-3 text-base font-bold text-white">
                  Daftar Petak & Pengelola
                </h2>
                <div className="space-y-2.5">
                  {devices.map((d) => (
                    <div
                      key={d.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-950/40 px-4 py-3"
                    >
                      <div>
                        <p className="font-semibold text-white">
                          {d.name}{" "}
                          <span className="text-xs font-normal text-slate-400">
                            ({d.id})
                          </span>
                        </p>
                        <p className="text-xs text-slate-400">
                          Pengelola: {d.owner_name || "-"} • Target:{" "}
                          {d.last_target_liter} L
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => startEditDevice(d)}
                          className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-sky-300 hover:bg-white/10"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={savingDevice}
                          onClick={() => handleDeleteDevice(d)}
                          className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20 disabled:opacity-60"
                        >
                          Hapus
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {editingDevice && (
                  <form
                    onSubmit={handleUpdateDevice}
                    className="mt-4 rounded-xl border border-sky-400/30 bg-sky-500/10 p-4 space-y-3"
                  >
                    <p className="text-sm font-bold text-white">
                      Edit {editingDevice.id}
                    </p>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <input
                        type="text"
                        required
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        placeholder="Nama Petak"
                        className="rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 text-sm text-white"
                      />
                      <input
                        type="text"
                        value={editOwner}
                        onChange={(e) => setEditOwner(e.target.value)}
                        placeholder="Nama Pengelola"
                        className="rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 text-sm text-white"
                      />
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        value={editTarget}
                        onChange={(e) => setEditTarget(e.target.value)}
                        placeholder="Target (L)"
                        className="rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 text-sm text-white"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={savingDevice}
                        className="rounded-xl bg-sky-500 px-4 py-1.5 text-xs font-bold text-white"
                      >
                        Simpan
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingDevice(null)}
                        className="rounded-xl border border-white/15 px-4 py-1.5 text-xs text-slate-300"
                      >
                        Batal
                      </button>
                    </div>
                  </form>
                )}
              </section>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
