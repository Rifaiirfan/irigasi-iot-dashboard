"use client";

import { SCHEDULE_DAY_OPTIONS, isValidScheduleTime } from "@/lib/schedule";

interface ScheduleTimeCardProps {
  enabled: boolean;
  time: string;
  days: number[];
  onToggleEnabled: () => void;
  onTimeChange: (time: string) => void;
  onDaysChange: (days: number[]) => void;
}

export function ScheduleTimeCard({
  enabled,
  time,
  days,
  onToggleEnabled,
  onTimeChange,
  onDaysChange,
}: ScheduleTimeCardProps) {
  const toggleDay = (day: number) => {
    const next = days.includes(day)
      ? days.filter((d) => d !== day)
      : [...days, day];
    onDaysChange(next.sort((a, b) => a - b));
  };

  return (
    <div
      className="rounded-xl border p-4 sm:p-5"
      style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
    >
      <div className="flex flex-wrap items-center justify-between mb-4 gap-3">
        <h3 className="font-medium text-base">Waktu & Hari</h3>

        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="Aktifkan jadwal otomatis"
          onClick={onToggleEnabled}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg px-1 focus:outline-none focus:ring-2"
        >
          <span className="text-sm" style={{ color: "var(--text-muted)" }}>
            Aktifkan jadwal otomatis
          </span>
          <span
            aria-hidden="true"
            className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors"
            style={{ backgroundColor: enabled ? "var(--primary)" : "#d1d5db" }}
          >
            <span
              className={`absolute left-1 h-4 w-4 rounded-full bg-white transition-transform ${
                enabled ? "translate-x-5" : ""
              }`}
            />
          </span>
        </button>
      </div>

      {/* Jam */}
      <div className="mb-4">
        <label
          htmlFor="schedule-time"
          className="block text-sm font-medium mb-1.5"
        >
          Jam (WIB)
        </label>
        <input
          id="schedule-time"
          type="time"
          value={time}
          onChange={(e) => onTimeChange(e.target.value)}
          aria-invalid={!isValidScheduleTime(time)}
          className="w-32 min-h-[44px] px-3 py-2 rounded-lg border text-sm"
          style={{
            backgroundColor: "var(--card)",
            borderColor: "var(--border)",
            color: "var(--text)",
          }}
        />
        <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
          Berlaku untuk semua petak yang mengikuti jadwal.
        </p>
      </div>

      {/* Hari */}
      <div>
        <p className="block text-sm font-medium mb-2">Hari Jadwal</p>
        <div className="grid grid-cols-7 gap-1.5">
          {SCHEDULE_DAY_OPTIONS.map((day) => {
            const active = days.includes(day.value);
            return (
              <button
                key={day.value}
                type="button"
                onClick={() => toggleDay(day.value)}
                aria-pressed={active}
                title={day.label}
                className="min-h-[44px] rounded-lg text-xs font-medium transition-colors focus:outline-none focus:ring-2"
                style={{
                  backgroundColor: active ? "var(--primary)" : "var(--bg-subtle)",
                  color: active ? "var(--primary-fg)" : "var(--text)",
                }}
              >
                {day.short}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
