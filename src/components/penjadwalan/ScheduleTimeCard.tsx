"use client";

import { ALL_SCHEDULE_DAYS, SCHEDULE_DAY_OPTIONS, isValidScheduleTime } from "@/lib/schedule";
import { Switch } from "../ui/Switch";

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

        <Switch
          checked={enabled}
          onChange={onToggleEnabled}
          ariaLabel="Aktifkan jadwal otomatis"
          label="Aktifkan jadwal otomatis"
        />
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
        <div className="flex flex-wrap gap-2">
          {/* Semua button */}
          <button
            type="button"
            onClick={() => onDaysChange([...days])}
            aria-pressed={days.length === ALL_SCHEDULE_DAYS.length}
            className={`btn btn-quiet min-h-[44px] min-w-[44px] rounded-lg text-xs font-medium focus:outline-none ${
              days.length === ALL_SCHEDULE_DAYS.length ? "btn-primary btn-lift" : ""
            }`}
          >
            Semua
          </button>
          {/* Day chips */}
          {SCHEDULE_DAY_OPTIONS.map((day) => {
            const active = days.includes(day.value);
            return (
              <button
                key={day.value}
                type="button"
                onClick={() => toggleDay(day.value)}
                aria-pressed={active}
                title={day.label}
                className={`btn min-h-[44px] min-w-[44px] rounded-lg text-xs font-medium focus:outline-none ${
                  active ? "btn-primary btn-lift" : "btn-subtle btn-quiet"
                }`}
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
