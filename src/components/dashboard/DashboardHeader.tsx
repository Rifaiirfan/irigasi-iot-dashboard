"use client";

import Link from "next/link";

interface DashboardHeaderProps {
  deviceCount: number;
  offlineCount: number;
  totalTarget: number;
  anyValveOpen: boolean;
  scheduleRunning: number;
  sending: boolean;
  onStopAll: () => void;
}

export function DashboardHeader({
  deviceCount,
  offlineCount,
  totalTarget,
  anyValveOpen,
  scheduleRunning,
  sending,
  onStopAll,
}: DashboardHeaderProps) {
  return (
    <div
      className="rounded-xl border p-4 sm:p-5"
      style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
    >
      <div className="flex items-center justify-between gap-3">
        {/* Left side */}
        <div>
          <h2 className="font-display text-lg font-bold">Penyiraman</h2>
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>
            {deviceCount} petak — {totalTarget.toFixed(1)} L target —{" "}
            {offlineCount} offline
          </p>
        </div>

        {/* Right side - Stop All button */}
        <button
          type="button"
          onClick={onStopAll}
          disabled={!anyValveOpen || sending}
          aria-label="Stop semua valve"
          className="min-h-[44px] min-w-[44px] px-4 rounded-lg border font-medium transition-colors disabled:cursor-not-allowed focus:outline-none focus:ring-2"
          style={{
            backgroundColor: anyValveOpen ? "#dc2626" : "var(--border)",
            color: anyValveOpen ? "#FFFFFF" : "var(--text-muted)",
            borderColor: anyValveOpen ? "#dc2626" : "var(--border)",
          }}
        >
          {sending
            ? "Mengirim..."
            : anyValveOpen
              ? "Stop Semua"
              : "Tidak ada valve terbuka"}
        </button>
      </div>

      {/* Active schedule indicator */}
      {scheduleRunning > 0 && (
        <div
          className="mt-3 pt-3 border-t"
          style={{ borderColor: "var(--border)" }}
        >
          <Link
            href="/penjadwalan"
            className="inline-flex items-center gap-2 text-sm hover:underline"
            style={{ color: "var(--primary)" }}
          >
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: "var(--primary)" }}
            />
            <span>
              Jadwal berjalan {scheduleRunning}/{deviceCount} petak • Klik untuk
              lihat detail
            </span>
          </Link>
        </div>
      )}
    </div>
  );
}
