"use client";

import { useMemo, useState } from "react";
import { AlertCircle } from "lucide-react";
import { useDashboard } from "../dashboard/DashboardContext";
import { isDeviceOnline } from "@/lib/device";
import {
  ALL_SCHEDULE_DAYS,
  DEFAULT_MAX_COMPENSATION,
  DEFAULT_SCHEDULE_TIME,
  getNextScheduleLabel,
  isValidScheduleTime,
} from "@/lib/schedule";
import {
  buildSchedulePayload,
  draftFromDevice,
  type DeviceScheduleDraft,
} from "@/lib/schedule-draft";
import { ScheduleSummaryCard } from "./ScheduleSummaryCard";
import { ScheduleTimeCard } from "./ScheduleTimeCard";
import { TargetTableCard } from "./TargetTableCard";
import { ExecutionCard } from "./ExecutionCard";
import { CompensationCard } from "./CompensationCard";
import { ScheduleActions } from "./ScheduleActions";
import { PlanPreviewCard } from "./PlanPreviewCard";
import { LatestSessionsCard } from "./LatestSessionsCard";

export function PenjadwalanTab() {
  const { devices, sessions, loading, error, refreshData } = useDashboard();

  const [overrides, setOverrides] = useState<
    Record<string, Partial<DeviceScheduleDraft>>
  >({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  // Draft diturunkan dari data perangkat + perubahan lokal (tanpa setState di effect)
  const drafts = useMemo(() => {
    const result: Record<string, DeviceScheduleDraft> = {};
    for (const device of devices) {
      result[device.id] = {
        ...draftFromDevice(device),
        ...overrides[device.id],
      };
    }
    return result;
  }, [devices, overrides]);

  const draftList = useMemo(
    () => devices.map((device) => drafts[device.id]),
    [devices, drafts]
  );

  const enabledDrafts = useMemo(
    () => draftList.filter((draft) => draft.schedule_enabled),
    [draftList]
  );

  const primaryDraft = enabledDrafts[0] ?? draftList[0];

  const scheduleTime = primaryDraft?.schedule_time ?? DEFAULT_SCHEDULE_TIME;
  const scheduleDays = primaryDraft?.schedule_days ?? ALL_SCHEDULE_DAYS;
  const scheduleEnabled = enabledDrafts.length > 0;

  const onlineCount = devices.filter((device) =>
    isDeviceOnline(device.last_seen_at)
  ).length;

  const totalTarget = enabledDrafts.reduce(
    (sum, draft) => sum + draft.base_target_liter,
    0
  );

  // Perkiraan jadwal berikutnya (WIB), memperhitungkan hari aktif tiap petak
  const nextLabel = useMemo(
    () => getNextScheduleLabel(enabledDrafts),
    [enabledDrafts]
  );

  const updateDraft = (
    deviceId: string,
    patch: Partial<DeviceScheduleDraft>
  ) => {
    setOverrides((prev) => ({
      ...prev,
      [deviceId]: { ...prev[deviceId], ...patch },
    }));
    setSaved(false);
  };

  const updateAll = (patch: Partial<DeviceScheduleDraft>) => {
    setOverrides((prev) => {
      const next: Record<string, Partial<DeviceScheduleDraft>> = { ...prev };
      for (const device of devices) {
        next[device.id] = { ...next[device.id], ...patch };
      }
      return next;
    });
    setSaved(false);
  };

  const handleToggleEnabled = () => {
    updateAll({ schedule_enabled: !scheduleEnabled });
  };

  const handleSave = async () => {
    setSaveError(null);

    for (const draft of draftList) {
      if (!isValidScheduleTime(draft.schedule_time)) {
        setSaveError(`Jam jadwal ${draft.name} tidak valid.`);
        return;
      }
      if (
        !Number.isFinite(draft.base_target_liter) ||
        draft.base_target_liter < 0.1
      ) {
        setSaveError(`Target ${draft.name} minimal 0,1 liter.`);
        return;
      }
      if (draft.schedule_enabled && draft.schedule_days.length === 0) {
        setSaveError(`Pilih minimal satu hari untuk ${draft.name}.`);
        return;
      }
    }

    setSaving(true);
    try {
      const res = await fetch("/api/schedule", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          devices: buildSchedulePayload(draftList),
        }),
      });

      let payload: { error?: string } = {};
      try {
        payload = await res.json();
      } catch {
        // body bukan JSON
      }

      if (!res.ok) {
        setSaveError(payload.error ?? "Gagal menyimpan jadwal.");
        return;
      }

      await refreshData();
      setOverrides({});
      setSaved(true);
      setPreviewOpen(false);
    } catch {
      setSaveError("Koneksi gagal saat menyimpan jadwal.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <PenjadwalanSkeleton />;
  }

  if (error) {
    return (
      <div
        className="rounded-xl border p-4 sm:p-5"
        style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
      >
        <div className="flex items-center gap-3">
          <AlertCircle className="h-5 w-5" style={{ color: "var(--amber)" }} />
          <p>{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <ScheduleSummaryCard
        activeCount={enabledDrafts.length}
        deviceCount={devices.length}
        onlineCount={onlineCount}
        nextLabel={nextLabel}
        totalTarget={totalTarget}
      />

      <ScheduleTimeCard
        enabled={scheduleEnabled}
        time={scheduleTime}
        days={scheduleDays}
        onToggleEnabled={handleToggleEnabled}
        onTimeChange={(time) => updateAll({ schedule_time: time })}
        onDaysChange={(days) => updateAll({ schedule_days: days })}
      />

      <TargetTableCard
        devices={devices}
        drafts={draftList}
        onDraftChange={updateDraft}
      />

      <ExecutionCard
        executionMode={primaryDraft?.execution_mode ?? "paralel"}
        staggerDelay={primaryDraft?.staggered_open_delay_seconds ?? 2}
        maxSolenoid={primaryDraft?.max_solenoid_open ?? null}
        timeout={primaryDraft?.timeout_per_plant_minutes ?? 30}
        missedTolerance={primaryDraft?.missed_tolerance_minutes ?? 30}
        onChange={(patch) => updateAll(patch)}
      />

      <CompensationCard
        enabled={primaryDraft?.compensation_enabled ?? true}
        maxPct={primaryDraft?.max_compensation_pct ?? DEFAULT_MAX_COMPENSATION}
        onChange={(patch) => updateAll(patch)}
      />

      <ScheduleActions
        saving={saving}
        saved={saved}
        error={saveError}
        previewOpen={previewOpen}
        canSave={draftList.length > 0}
        onSave={handleSave}
        onTogglePreview={() => setPreviewOpen((open) => !open)}
      />

      {previewOpen && (
        <PlanPreviewCard drafts={enabledDrafts} sessions={sessions} />
      )}

      <LatestSessionsCard devices={devices} sessions={sessions} />
    </div>
  );
}

function PenjadwalanSkeleton() {
  return (
    <div className="space-y-5">
      {[...Array(6)].map((_, i) => (
        <div
          key={i}
          className="rounded-xl border p-4 sm:p-5"
          style={{
            backgroundColor: "var(--card)",
            borderColor: "var(--border)",
          }}
        >
          <div className="h-5 bg-gray-200 dark:bg-gray-700 rounded w-1/3 animate-pulse mb-2" />
          <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-1/4 animate-pulse" />
        </div>
      ))}
    </div>
  );
}
