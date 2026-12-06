export interface Device {
  id: string;
  name: string;
  owner_name?: string | null;
  is_valve_open: boolean;
  last_flow_lpm: number;
  last_session_liter: number;
  last_target_liter: number;
  last_seen_at: string | null;
  created_at: string;
}

export interface IrrigationSession {
  id: string;
  device_id: string;
  started_at: string;
  ended_at: string | null;
  target_liter: number;
  actual_liter: number;
  stop_reason: string | null;
  status: "active" | "completed";
}

export interface Reading {
  id: number;
  device_id: string;
  session_id: string | null;
  flow_lpm: number;
  session_liter: number;
  valve_open: boolean;
  recorded_at: string;
}

export interface DeviceCommand {
  id: string;
  device_id: string;
  action: "open" | "stop";
  target_liter: number | null;
  status: "pending" | "sent" | "completed" | "cancelled";
  created_at: string;
  sent_at: string | null;
}

export const DEVICE_ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;
