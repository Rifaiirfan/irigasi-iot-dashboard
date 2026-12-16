"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import type { Alert, Device, Reading, Session } from "@/lib/types";

export interface DashboardContextValue {
  devices: Device[];
  sessions: Session[];
  readings: Reading[];
  alerts: Alert[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  commandError: string | null;
  notice: string | null;
  clearCommandError: () => void;
  clearNotice: () => void;
  refreshData: () => Promise<void>;
  acknowledgeAlert: (id?: string) => Promise<void>;
  sending: boolean;
  sendCommand: (
    deviceId: string,
    action: "open" | "stop" | "open_with_pump" | "stop_with_pump",
    targetLiter?: number
  ) => Promise<boolean>;
}

const DashboardContext = createContext<DashboardContextValue | null>(null);

export function useDashboard() {
  const ctx = useContext(DashboardContext);
  if (!ctx) throw new Error("useDashboard must be used within DashboardProvider");
  return ctx;
}

const POLL_INTERVAL_MS = 10_000;

interface DashboardPayload {
  devices: Device[];
  sessions: Session[];
  readings: Reading[];
  alerts: Alert[];
}

export function DashboardProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [devices, setDevices] = useState<Device[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [readings, setReadings] = useState<Reading[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [commandError, setCommandError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch("/api/dashboard", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      if (!res.ok) {
        setError("Gagal mengambil data.");
        return;
      }
      const payload = (await res.json()) as DashboardPayload;
      setDevices(payload.devices ?? []);
      setSessions(payload.sessions ?? []);
      setReadings(payload.readings ?? []);
      setAlerts(payload.alerts ?? []);
      setError(null);
    } catch {
      setError("Gagal mengambil data.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  const refreshData = useCallback(async () => {
    setRefreshing(true);
    try {
      await fetchData();
    } finally {
      setRefreshing(false);
    }
  }, [fetchData]);

  useEffect(() => {
    // Muat pertama secara asinkron agar tidak memicu cascading render.
    queueMicrotask(() => {
      void fetchData();
    });
    const timer = setInterval(() => {
      void fetchData();
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [fetchData]);

  const acknowledgeAlert = useCallback(async (id?: string) => {
    try {
      const res = await fetch("/api/alerts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(id ? { id } : { all: true }),
      });
      if (!res.ok) {
        setCommandError("Gagal menandai alert.");
        return;
      }
      setAlerts((prev) =>
        id ? prev.filter((alert) => alert.id !== id) : []
      );
    } catch {
      setCommandError("Koneksi gagal saat menandai alert.");
    }
  }, []);

  const sendCommand = useCallback(
    async (
      deviceId: string,
      action: "open" | "stop" | "open_with_pump" | "stop_with_pump",
      targetLiterInput?: number
    ): Promise<boolean> => {
      setSending(true);
      try {
        const device = devices.find((d) => d.id === deviceId);
        const targetLiter =
          targetLiterInput ??
          (device?.base_target_liter || device?.last_target_liter || 1);

        const res = await fetch("/api/command", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            deviceId,
            action,
            targetLiter: (action === "open" || action === "open_with_pump") ? targetLiter : undefined,
          }),
        });

        if (!res.ok) {
          let message = "Gagal mengirim perintah.";
          try {
            const json = (await res.json()) as { error?: string };
            if (json.error) message = json.error;
          } catch {
            // abaikan body yang bukan JSON
          }
          setCommandError(message);
          setNotice(null);
          return false;
        }

        const label = device?.name ?? deviceId;
        setCommandError(null);
        setNotice(
          action === "open"
            ? `Perintah buka valve dikirim ke ${label} (${targetLiter} L).`
            : action === "open_with_pump"
            ? `Perintah buka valve + pompa dikirim ke ${label} (${targetLiter} L).`
            : `Perintah stop dikirim ke ${label}.`
        );
        await fetchData();
        return true;
      } catch {
        setCommandError("Koneksi gagal saat mengirim perintah.");
        setNotice(null);
        return false;
      } finally {
        setSending(false);
      }
    },
    [devices, fetchData]
  );

  const value: DashboardContextValue = {
    devices,
    sessions,
    readings,
    alerts,
    loading,
    refreshing,
    error,
    commandError,
    notice,
    clearCommandError: () => setCommandError(null),
    clearNotice: () => setNotice(null),
    refreshData,
    acknowledgeAlert,
    sending,
    sendCommand,
  };

  return (
    <DashboardContext.Provider value={value}>
      {children}
    </DashboardContext.Provider>
  );
}

export { DashboardContext };
