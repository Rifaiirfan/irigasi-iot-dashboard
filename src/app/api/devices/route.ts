import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { DEVICE_ID_REGEX } from "@/lib/types";

interface DeviceBody {
  id?: string;
  name?: string;
  ownerName?: string;
  defaultTargetLiter?: number;
  controlMode?: "manual" | "auto";
  deviationAlertPct?: number;
}

function has(body: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(body, key);
}

function isNumberInRange(
  value: unknown,
  min: number,
  max: number
): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max
  );
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: DeviceBody;
  try {
    body = (await request.json()) as DeviceBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const id = typeof body.id === "string" ? body.id.trim() : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const ownerName =
    typeof body.ownerName === "string" ? body.ownerName.trim() : "";
  const defaultTarget =
    typeof body.defaultTargetLiter === "number" &&
    Number.isFinite(body.defaultTargetLiter) &&
    body.defaultTargetLiter > 0
      ? body.defaultTargetLiter
      : 2.0;

  if (!DEVICE_ID_REGEX.test(id)) {
    return NextResponse.json(
      { error: "ID petak hanya boleh huruf, angka, '-' atau '_' (maks 64)." },
      { status: 400 }
    );
  }
  if (!name || name.length > 64) {
    return NextResponse.json(
      { error: "Nama petak wajib diisi (maks 64 karakter)." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("devices")
    .select("id")
    .eq("id", id)
    .maybeSingle();

  if (existing) {
    return NextResponse.json(
      { error: `Petak dengan ID '${id}' sudah terdaftar.` },
      { status: 409 }
    );
  }

  const { data, error } = await admin
    .from("devices")
    .insert({
      id,
      name,
      owner_name: ownerName || null,
      last_target_liter: defaultTarget,
      base_target_liter: defaultTarget,
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json(
      { error: "Gagal menambah petak. Pastikan kolom owner_name sudah ada di Supabase." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, device: data }, { status: 201 });
}

export async function PATCH(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: DeviceBody;
  try {
    body = (await request.json()) as DeviceBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const id = typeof body.id === "string" ? body.id.trim() : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const ownerName =
    typeof body.ownerName === "string" ? body.ownerName.trim() : "";

  if (!DEVICE_ID_REGEX.test(id)) {
    return NextResponse.json({ error: "Invalid device ID" }, { status: 400 });
  }

  const updateData: Record<string, unknown> = {};

  if (has(body, "name")) {
    if (!name || name.length > 64) {
      return NextResponse.json(
        { error: "Nama petak wajib diisi (maks 64 karakter)." },
        { status: 400 }
      );
    }
    updateData.name = name;
  }

  if (has(body, "ownerName")) {
    updateData.owner_name = ownerName || null;
  }

  if (
    typeof body.defaultTargetLiter === "number" &&
    Number.isFinite(body.defaultTargetLiter) &&
    body.defaultTargetLiter > 0
  ) {
    updateData.last_target_liter = body.defaultTargetLiter;
    updateData.base_target_liter = body.defaultTargetLiter;
  }

  if (has(body, "controlMode")) {
    if (body.controlMode !== "manual" && body.controlMode !== "auto") {
      return NextResponse.json(
        { error: "controlMode harus 'manual' atau 'auto'." },
        { status: 400 }
      );
    }
    updateData.control_mode = body.controlMode;
  }

  if (has(body, "deviationAlertPct")) {
    if (!isNumberInRange(body.deviationAlertPct, 0, 100)) {
      return NextResponse.json(
        { error: "deviationAlertPct harus 0-100." },
        { status: 400 }
      );
    }
    updateData.deviation_alert_pct = body.deviationAlertPct;
  }

  if (Object.keys(updateData).length === 0) {
    return NextResponse.json(
      { error: "Tidak ada data yang diubah." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();

  const { data, error } = await admin
    .from("devices")
    .update(updateData)
    .eq("id", id)
    .select("*")
    .single();

  if (error) {
    if (error.code === "PGRST116") {
      return NextResponse.json(
        { error: "Petak tidak ditemukan." },
        { status: 404 }
      );
    }
    return NextResponse.json(
      { error: "Gagal memperbarui data petak." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, device: data });
}

export async function DELETE(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const id = (searchParams.get("id") ?? "").trim();

  if (!DEVICE_ID_REGEX.test(id)) {
    return NextResponse.json({ error: "Invalid device ID" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { error } = await admin.from("devices").delete().eq("id", id);

  if (error) {
    return NextResponse.json(
      { error: "Gagal menghapus petak/pengelola." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}