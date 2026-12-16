"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import type { Alert, Device, Reading, Session } from "@/lib/types";

export interface DashboardContextValue {
  devices: Device[];
  sessions: Session[];
  readings: Reading[];
  alerts: Alert[];
  loading: boolean;
  error: string | null;
  commandError: string | null;
  clearCommandError: () => void;
  refreshData: () => Promise<void>;
  sending: boolean;
  sendCommand: (deviceId: string, action: "open" | "stop") => Promise<void>;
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
  const [devices, setDevices] = useState<Device[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [readings, setReadings] = useState<Reading[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [commandError, setCommandError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch("/api/dashboard", { cache: "no-store" });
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
  }, []);

  const refreshData = useCallback(async () => {
    setLoading(true);
    await fetchData();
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

  const sendCommand = useCallback(
    async (deviceId: string, action: "open" | "stop") => {
      setSending(true);
      try {
        const device = devices.find((d) => d.id === deviceId);
        const targetLiter =
          device?.base_target_liter || device?.last_target_liter || 1;

        const res = await fetch("/api/command", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            deviceId,
            action,
            targetLiter: action === "open" ? targetLiter : undefined,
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
          return;
        }

        setCommandError(null);
        await fetchData();
      } catch {
        setCommandError("Koneksi gagal saat mengirim perintah.");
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
    error,
    commandError,
    clearCommandError: () => setCommandError(null),
    refreshData,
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
