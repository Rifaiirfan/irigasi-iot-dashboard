"use client";

import { Save, Eye, CheckCircle, AlertCircle } from "lucide-react";

interface ScheduleActionsProps {
  saving: boolean;
  saved: boolean;
  error: string | null;
  previewOpen: boolean;
  canSave: boolean;
  onSave: () => void;
  onTogglePreview: () => void;
}

export function ScheduleActions({
  saving,
  saved,
  error,
  previewOpen,
  canSave,
  onSave,
  onTogglePreview,
}: ScheduleActionsProps) {
  return (
    <div
      className="rounded-xl border p-4 sm:p-5"
      style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <h3 className="font-medium text-base">Tindakan</h3>

          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={onTogglePreview}
              disabled={saving}
              aria-expanded={previewOpen}
              className="btn btn-outline btn-quiet flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-lg font-medium focus:outline-none"
              style={
                previewOpen
                  ? {
                      backgroundColor: "var(--water-soft)",
                      borderColor: "var(--water)",
                      color: "var(--water)",
                    }
                  : undefined
              }
            >
              <Eye className="h-4 w-4" />
              {previewOpen ? "Tutup Pratinjau" : "Pratinjau Target"}
            </button>

            <button
              type="button"
              onClick={onSave}
              disabled={saving || !canSave}
              className="btn btn-primary btn-lift flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-lg font-medium focus:outline-none"
            >
              <Save className="h-4 w-4" />
              {saving ? "Menyimpan..." : "Simpan Jadwal"}
            </button>
          </div>
        </div>

        {error && (
          <div
            className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm"
            style={{
              backgroundColor: "var(--danger-soft)",
              borderColor: "var(--danger)",
              color: "var(--danger)",
            }}
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {saved && !error && (
          <div
            className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm"
            style={{
              backgroundColor: "var(--primary-soft)",
              borderColor: "var(--primary)",
              color: "var(--primary)",
            }}
          >
            <CheckCircle className="h-4 w-4 shrink-0" />
            <span>Jadwal berhasil disimpan.</span>
          </div>
        )}
      </div>
    </div>
  );
}
