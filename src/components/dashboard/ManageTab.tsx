"use client";

import { useState } from "react";
import { Pencil, Plus, Sprout, Trash2 } from "lucide-react";
import { useDashboard } from "./DashboardContext";
import { isDeviceOnline } from "@/lib/device";
import type { Device } from "@/lib/types";
import { ErrorBox, TabSkeleton } from "./HistoryTab";

export function ManageTab() {
  const { devices, loading, error, refreshData, clearNotice } = useDashboard();

  const [newId, setNewId] = useState("");
  const [newName, setNewName] = useState("");
  const [newOwner, setNewOwner] = useState("");
  const [newTarget, setNewTarget] = useState("2");
  const [savingDevice, setSavingDevice] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const [editingDevice, setEditingDevice] = useState<Device | null>(null);
  const [editName, setEditName] = useState("");
  const [editOwner, setEditOwner] = useState("");
  const [editTarget, setEditTarget] = useState("2");

  const showSuccess = (message: string) => {
    setFormError(null);
    setFormSuccess(message);
    clearNotice();
  };

  const showError = (message: string) => {
    setFormSuccess(null);
    setFormError(message);
  };

  const handleCreateDevice = async (event: React.FormEvent) => {
    event.preventDefault();
    setSavingDevice(true);
    showError("");
    try {
      const res = await fetch("/api/devices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: newId,
          name: newName,
          ownerName: newOwner,
          defaultTargetLiter: Number(newTarget) || 2,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        device?: Device;
      };
      if (!res.ok) {
        showError(json.error || "Gagal menambah petak.");
        return;
      }
      setNewId("");
      setNewName("");
      setNewOwner("");
      setNewTarget("2");
      showSuccess(`Petak '${json.device?.name ?? newId}' ditambahkan.`);
      await refreshData();
    } catch {
      showError("Gagal terhubung ke server.");
    } finally {
      setSavingDevice(false);
    }
  };

  const startEditDevice = (device: Device) => {
    setEditingDevice(device);
    setEditName(device.name);
    setEditOwner(device.owner_name ?? "");
    setEditTarget(String(device.last_target_liter));
  };

  const handleUpdateDevice = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editingDevice) return;
    setSavingDevice(true);
    showError("");
    try {
      const res = await fetch("/api/devices", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingDevice.id,
          name: editName,
          ownerName: editOwner,
          defaultTargetLiter: Number(editTarget) || 2,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        showError(json.error || "Gagal memperbarui petak.");
        return;
      }
      setEditingDevice(null);
      showSuccess("Data petak & pengelola diperbarui.");
      await refreshData();
    } catch {
      showError("Gagal terhubung ke server.");
    } finally {
      setSavingDevice(false);
    }
  };

  const handleDeleteDevice = async (device: Device) => {
    if (
      !window.confirm(
        `Hapus petak "${device.name}" (${device.id}) beserta riwayatnya?`
      )
    ) {
      return;
    }
    setSavingDevice(true);
    showError("");
    try {
      const res = await fetch(
        `/api/devices?id=${encodeURIComponent(device.id)}`,
        { method: "DELETE" }
      );
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        showError(json.error || "Gagal menghapus petak.");
        return;
      }
      if (editingDevice?.id === device.id) setEditingDevice(null);
      showSuccess(`Petak '${device.name}' dihapus.`);
      await refreshData();
    } catch {
      showError("Gagal terhubung ke server.");
    } finally {
      setSavingDevice(false);
    }
  };

  if (loading) {
    return <TabSkeleton />;
  }

  if (error) {
    return <ErrorBox message={error} />;
  }

  return (
    <div className="space-y-5">
      {(formError || formSuccess) && (
        <div
          className="rounded-xl border px-4 py-3 text-sm"
          style={{
            backgroundColor: formError ? "var(--danger-soft)" : "var(--primary-soft)",
            borderColor: formError ? "var(--danger)" : "var(--primary)",
            color: formError ? "var(--danger)" : "var(--primary)",
          }}
          role="status"
        >
          {formError || formSuccess}
        </div>
      )}

      <section
        className="rounded-xl border p-4 sm:p-5 space-y-3"
        style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
      >
        <div className="flex items-center gap-2">
          <Sprout className="h-4 w-4" style={{ color: "var(--primary)" }} />
          <h2 className="font-display text-base font-bold">
            Tambah Petak &amp; Pengelola
          </h2>
        </div>
        <p className="text-xs" style={{ color: "var(--text-muted)" }}>
          Samakan ID Petak (misal <code>petak-2</code>) dengan{" "}
          <code>DEVICE_ID</code> pada firmware ESP32.
        </p>
        <form
          onSubmit={handleCreateDevice}
          className="grid gap-3 sm:grid-cols-5 sm:items-end"
        >
          <div>
            <label
              className="block text-xs font-medium mb-1"
              style={{ color: "var(--text-muted)" }}
            >
              ID Petak
            </label>
            <input
              type="text"
              required
              placeholder="petak-2"
              value={newId}
              onChange={(e) => setNewId(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border px-3 text-sm"
              style={{
                backgroundColor: "var(--card)",
                borderColor: "var(--border)",
                color: "var(--text)",
              }}
            />
          </div>
          <div>
            <label
              className="block text-xs font-medium mb-1"
              style={{ color: "var(--text-muted)" }}
            >
              Nama Petak
            </label>
            <input
              type="text"
              required
              placeholder="Petak 2"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border px-3 text-sm"
              style={{
                backgroundColor: "var(--card)",
                borderColor: "var(--border)",
                color: "var(--text)",
              }}
            />
          </div>
          <div>
            <label
              className="block text-xs font-medium mb-1"
              style={{ color: "var(--text-muted)" }}
            >
              Pengelola / Petani
            </label>
            <input
              type="text"
              placeholder="Pak Budi"
              value={newOwner}
              onChange={(e) => setNewOwner(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border px-3 text-sm"
              style={{
                backgroundColor: "var(--card)",
                borderColor: "var(--border)",
                color: "var(--text)",
              }}
            />
          </div>
          <div>
            <label
              className="block text-xs font-medium mb-1"
              style={{ color: "var(--text-muted)" }}
            >
              Target (L)
            </label>
            <input
              type="number"
              step="0.1"
              min="0.1"
              value={newTarget}
              onChange={(e) => setNewTarget(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border px-3 text-sm tabular-nums"
              style={{
                backgroundColor: "var(--card)",
                borderColor: "var(--border)",
                color: "var(--text)",
              }}
            />
          </div>
          <button
            type="submit"
            disabled={savingDevice}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg px-4 text-sm font-semibold disabled:opacity-60 cursor-pointer"
            style={{
              backgroundColor: "var(--primary)",
              color: "var(--primary-fg)",
            }}
          >
            <Plus className="h-4 w-4" />
            {savingDevice ? "Menyimpan..." : "Tambah"}
          </button>
        </form>
      </section>

      <section
        className="rounded-xl border p-4 sm:p-5 space-y-3"
        style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
      >
        <h2 className="font-display text-base font-bold">
          Daftar Petak &amp; Pengelola
        </h2>

        <div className="space-y-2.5">
          {devices.map((device) => (
            <div
              key={device.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3.5 py-3"
              style={{
                backgroundColor: "var(--bg-subtle)",
                borderColor: "var(--border)",
              }}
            >
              <div>
                <p className="font-semibold text-sm">
                  {device.name}{" "}
                  <span
                    className="text-xs font-normal"
                    style={{ color: "var(--text-muted)" }}
                  >
                    ({device.id})
                  </span>
                </p>
                <p
                  className="text-xs mt-0.5 tabular-nums"
                  style={{ color: "var(--text-muted)" }}
                >
                  Pengelola: {device.owner_name || "-"} • Target:{" "}
                  {device.last_target_liter} L •{" "}
                  {isDeviceOnline(device.last_seen_at) ? "Online" : "Offline"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => startEditDevice(device)}
                  className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg border px-3 text-xs font-medium cursor-pointer"
                  style={{
                    backgroundColor: "var(--card)",
                    borderColor: "var(--border)",
                    color: "var(--text)",
                  }}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  disabled={savingDevice}
                  onClick={() => handleDeleteDevice(device)}
                  className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg border px-3 text-xs font-medium disabled:opacity-60 cursor-pointer"
                  style={{
                    backgroundColor: "var(--danger-soft)",
                    borderColor: "var(--danger)",
                    color: "var(--danger)",
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Hapus
                </button>
              </div>
            </div>
          ))}
          {devices.length === 0 && (
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>
              Belum ada petak terdaftar.
            </p>
          )}
        </div>

        {editingDevice && (
          <form
            onSubmit={handleUpdateDevice}
            className="mt-4 rounded-xl border p-4 space-y-3"
            style={{
              backgroundColor: "var(--bg-subtle)",
              borderColor: "var(--primary)",
            }}
          >
            <p className="text-sm font-bold">Edit {editingDevice.id}</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <input
                type="text"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                placeholder="Nama Petak"
                className="min-h-[44px] rounded-lg border px-3 text-sm"
                style={{
                  backgroundColor: "var(--card)",
                  borderColor: "var(--border)",
                  color: "var(--text)",
                }}
              />
              <input
                type="text"
                value={editOwner}
                onChange={(e) => setEditOwner(e.target.value)}
                placeholder="Nama Pengelola"
                className="min-h-[44px] rounded-lg border px-3 text-sm"
                style={{
                  backgroundColor: "var(--card)",
                  borderColor: "var(--border)",
                  color: "var(--text)",
                }}
              />
              <input
                type="number"
                step="0.1"
                min="0.1"
                value={editTarget}
                onChange={(e) => setEditTarget(e.target.value)}
                placeholder="Target (L)"
                className="min-h-[44px] rounded-lg border px-3 text-sm tabular-nums"
                style={{
                  backgroundColor: "var(--card)",
                  borderColor: "var(--border)",
                  color: "var(--text)",
                }}
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={savingDevice}
                className="min-h-[44px] rounded-lg px-4 text-xs font-semibold cursor-pointer disabled:opacity-60"
                style={{
                  backgroundColor: "var(--primary)",
                  color: "var(--primary-fg)",
                }}
              >
                Simpan
              </button>
              <button
                type="button"
                onClick={() => setEditingDevice(null)}
                className="min-h-[44px] rounded-lg border px-4 text-xs font-medium cursor-pointer"
                style={{
                  backgroundColor: "var(--card)",
                  borderColor: "var(--border)",
                  color: "var(--text)",
                }}
              >
                Batal
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
