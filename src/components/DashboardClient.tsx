"use client";

import { useCallback, useEffect, useState } from "react";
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

function isDeviceOnline(lastSeenAt: string | null): boolean {
  if (!lastSeenAt) return false;
  return Date.now() - new Date(lastSeenAt).getTime() < 90_000; // < 90 detik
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
            ? `Perintah BUKA (${targetLiter} L) dikirim ke ${deviceId}. ESP32 akan mengambil dalam ≤10 detik.`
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

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <div>
            <h1 className="text-base sm:text-lg font-bold text-slate-900">
              💧 Monitoring Pemerataan Air
            </h1>
            <p className="text-xs text-slate-500">{userEmail}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={refreshData}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              Muat Ulang
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700"
            >
              Keluar
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 p-4 pb-12">
        {/* Kartu Tiap Petak */}
        <section>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
            Status Petak Lahan
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-slate-900">{d.name}</h3>
                      <p className="text-xs text-slate-400">{d.id}</p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        online
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {online ? "Online" : "Offline"}
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                    <div className="rounded-xl bg-slate-50 p-2.5">
                      <p className="text-xs text-slate-500">Status Valve</p>
                      <p
                        className={`mt-0.5 font-bold ${
                          d.is_valve_open
                            ? "text-emerald-600"
                            : "text-slate-700"
                        }`}
                      >
                        {d.is_valve_open ? "TERBUKA" : "TERTUTUP"}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-2.5">
                      <p className="text-xs text-slate-500">Debit</p>
                      <p className="mt-0.5 font-bold text-slate-900">
                        {d.last_flow_lpm.toFixed(2)} L/mnt
                      </p>
                    </div>
                  </div>

                  <div className="mt-3">
                    <div className="flex justify-between text-xs text-slate-600 mb-1">
                      <span>Total Sesi</span>
                      <span className="font-semibold">
                        {d.last_session_liter.toFixed(2)} /{" "}
                        {d.last_target_liter.toFixed(2)} L
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full bg-emerald-500 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between text-[11px] text-slate-400">
                    <span>Terakhir kirim: {formatTime(d.last_seen_at)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Kontrol & Stop Darurat */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm">
          <h2 className="mb-3 text-base font-bold text-slate-900">
            Kontrol Valve & Target Air
          </h2>

          <form
            onSubmit={handleOpenSubmit}
            className="grid gap-3 sm:grid-cols-4 sm:items-end"
          >
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Pilih Petak
              </label>
              <select
                value={selectedDeviceId}
                onChange={(e) => setSelectedDeviceId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
              >
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.id})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Target Liter
              </label>
              <input
                type="number"
                step="0.1"
                min="0.1"
                max="10000"
                value={targetInput}
                onChange={(e) => setTargetInput(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={sending}
              className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {sending ? "Mengirim..." : "Buka Valve"}
            </button>

            <button
              type="button"
              disabled={sending}
              onClick={() => sendCommand(selectedDeviceId, "stop")}
              className="rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
            >
              🛑 Stop Darurat
            </button>
          </form>

          {feedback && (
            <div
              className={`mt-3 rounded-xl px-3.5 py-2.5 text-sm ${
                feedback.type === "ok"
                  ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                  : "bg-rose-50 text-rose-800 border border-rose-200"
              }`}
            >
              {feedback.text}
            </div>
          )}
        </section>

        {/* Perbandingan Pemerataan Antar Petak */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm">
          <h2 className="mb-3 text-base font-bold text-slate-900">
            Perbandingan Pemerataan Antar Petak
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="py-2 pr-3">Petak</th>
                  <th className="py-2 pr-3">Target (L)</th>
                  <th className="py-2 pr-3">Aktual (L)</th>
                  <th className="py-2">Selisih (%)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {devices.map((d) => {
                  const diffStr = calcDiffPercent(
                    d.last_session_liter,
                    d.last_target_liter
                  );
                  return (
                    <tr key={d.id}>
                      <td className="py-2.5 pr-3 font-medium">{d.name}</td>
                      <td className="py-2.5 pr-3">
                        {d.last_target_liter.toFixed(2)}
                      </td>
                      <td className="py-2.5 pr-3 font-semibold">
                        {d.last_session_liter.toFixed(2)}
                      </td>
                      <td className="py-2.5 font-semibold text-slate-700">
                        {diffStr}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Grafik Riwayat */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">
              Grafik Riwayat ({selectedDeviceId})
            </h2>
          </div>
          <HistoryChart
            readings={readings}
            selectedDeviceId={selectedDeviceId}
          />
        </section>

        {/* Riwayat Sesi */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm">
          <h2 className="mb-3 text-base font-bold text-slate-900">
            Riwayat Sesi Terakhir
          </h2>
          {sessions.length === 0 ? (
            <p className="text-sm text-slate-500">Belum ada riwayat sesi.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="py-2 pr-3">Petak</th>
                    <th className="py-2 pr-3">Mulai</th>
                    <th className="py-2 pr-3">Target / Aktual</th>
                    <th className="py-2 pr-3">Selisih</th>
                    <th className="py-2">Alasan Berhenti</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sessions.map((s) => (
                    <tr key={s.id}>
                      <td className="py-2 pr-3 font-medium">{s.device_id}</td>
                      <td className="py-2 pr-3 text-slate-500">
                        {formatTime(s.started_at)}
                      </td>
                      <td className="py-2 pr-3">
                        {s.target_liter.toFixed(2)} L /{" "}
                        <span className="font-semibold">
                          {s.actual_liter.toFixed(2)} L
                        </span>
                      </td>
                      <td className="py-2 pr-3">
                        {calcDiffPercent(s.actual_liter, s.target_liter)}
                      </td>
                      <td className="py-2">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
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
      </main>
    </div>
  );
}
