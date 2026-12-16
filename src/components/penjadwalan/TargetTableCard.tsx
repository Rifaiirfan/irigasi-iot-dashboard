"use client";

import type { Device } from "@/lib/types";
import type { DeviceScheduleDraft } from "@/lib/schedule-draft";
import { isDeviceOnline } from "@/lib/device";
import { NumberField } from "./NumberField";

interface TargetTableCardProps {
  devices: Device[];
  drafts: DeviceScheduleDraft[];
  onDraftChange: (
    deviceId: string,
    patch: Partial<DeviceScheduleDraft>
  ) => void;
}

export function TargetTableCard({
  devices,
  drafts,
  onDraftChange,
}: TargetTableCardProps) {
  const draftById = new Map(drafts.map((draft) => [draft.id, draft]));

  if (devices.length === 0) {
    return (
      <div
        className="rounded-xl border p-4 sm:p-5"
        style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
      >
        <h3 className="font-medium text-base mb-3">Target per Petak</h3>
        <p className="text-sm" style={{ color: "var(--text-muted)" }}>
          Belum ada petak terdaftar.
        </p>
      </div>
    );
  }

  return (
    <div
      className="rounded-xl border p-4 sm:p-5"
      style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
    >
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-medium text-base">Target per Petak</h3>
        <span className="text-xs" style={{ color: "var(--text-muted)" }}>
          {drafts.filter((draft) => draft.schedule_enabled).length} petak aktif
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead>
            <tr className="border-b" style={{ borderColor: "var(--border)" }}>
              <th className="px-3 py-2 min-w-[80px]">Ikut jadwal</th>
              <th className="px-3 py-2 min-w-[100px]">Nama</th>
              <th className="px-3 py-2 min-w-[80px]">Status</th>
              <th className="px-3 py-2 min-w-[100px]">Target (L)</th>
              <th className="px-3 py-2 min-w-[80px]">Dosis</th>
            </tr>
          </thead>
          <tbody>
            {devices.map((device) => {
              const draft = draftById.get(device.id);
              if (!draft) return null;
              const online = isDeviceOnline(device.last_seen_at);
              const dosageTarget =
                device.dosage_liter_per_m2 !== null &&
                device.area_m2 !== null
                  ? device.dosage_liter_per_m2 * device.area_m2
                  : null;

              return (
                <tr
                  key={device.id}
                  className="border-b"
                  style={{ borderColor: "var(--border)" }}
                >
                  <td className="px-3 py-2">
                    <label className="btn btn-quiet inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.schedule_enabled}
                        onChange={(e) =>
                          onDraftChange(device.id, {
                            schedule_enabled: e.target.checked,
                          })
                        }
                        aria-label={`Ikut jadwal ${device.name}`}
                        className="h-5 w-5 accent-[var(--primary)] cursor-pointer"
                      />
                    </label>
                  </td>

                  <td className="px-3 py-2">{device.name}</td>

                  <td className="px-3 py-2">
                    <span
                      className="text-xs px-2 py-0.5 rounded"
                      style={{
                        backgroundColor: online ? "#22c55e" : "#9ca3af",
                        color: "#FFFFFF",
                      }}
                    >
                      {online ? "Online" : "Offline"}
                    </span>
                  </td>

                  <td className="px-3 py-2">
                    <span className="inline-flex items-center gap-1">
                      <NumberField
                        value={draft.base_target_liter}
                        min={0.1}
                        max={10000}
                        step={0.1}
                        ariaLabel={`Target ${device.name}`}
                        onCommit={(value) =>
                          onDraftChange(device.id, {
                            base_target_liter: value,
                          })
                        }
                        className="w-20 min-h-[44px] px-2 py-1 border rounded text-sm"
                        style={{
                          backgroundColor: "var(--card)",
                          borderColor: "var(--border)",
                          color: "var(--text)",
                        }}
                      />
                      <span className="text-xs">L</span>
                    </span>
                  </td>

                  <td className="px-3 py-2">
                    {dosageTarget !== null ? (
                      <details>
                        <summary
                          className="text-xs cursor-pointer underline"
                          style={{ color: "var(--primary)" }}
                        >
                          Lihat
                        </summary>
                        <div className="text-xs mt-1 space-y-1">
                          <p>Dosis: {device.dosage_liter_per_m2} L/m²</p>
                          <p>Luas: {device.area_m2} m²</p>
                          <p>Target: {dosageTarget.toFixed(1)} L</p>
                        </div>
                      </details>
                    ) : (
                      "-"
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
