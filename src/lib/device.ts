import type { Device } from "./types";

const ONLINE_WINDOW_MS = 90_000;

export function isDeviceOnline(lastSeenAt: string | null): boolean {
  if (!lastSeenAt) return false;
  return Date.now() - new Date(lastSeenAt).getTime() < ONLINE_WINDOW_MS;
}

export type DeviceStatus = "irrigating" | "ready" | "offline";

export function getDeviceStatus(device: Device): DeviceStatus {
  if (!isDeviceOnline(device.last_seen_at)) return "offline";
  return device.is_valve_open ? "irrigating" : "ready";
}
