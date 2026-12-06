"use client";

export function DashboardSkeleton() {
  return (
    <div className="space-y-4 animate-pulse" aria-label="Memuat data">
      <div
        className="h-12 rounded-xl border"
        style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
      />
      <div
        className="h-44 rounded-xl border"
        style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <div
          className="h-32 rounded-xl border"
          style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
        />
        <div
          className="h-32 rounded-xl border"
          style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
        />
      </div>
    </div>
  );
}
