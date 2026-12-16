import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { DEVICE_ID_REGEX, type Reading } from "@/lib/types";

const MAX_LIMIT = 500;
const DEFAULT_LIMIT = 60;

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const deviceId = searchParams.get("deviceId");
  const limitParam = Number(searchParams.get("limit") ?? DEFAULT_LIMIT);

  const limit = Number.isFinite(limitParam)
    ? Math.min(MAX_LIMIT, Math.max(1, Math.trunc(limitParam)))
    : DEFAULT_LIMIT;

  if (deviceId !== null && !DEVICE_ID_REGEX.test(deviceId)) {
    return NextResponse.json({ error: "Invalid deviceId" }, { status: 400 });
  }

  const admin = createAdminClient();
  let query = admin
    .from("readings")
    .select("*")
    .order("recorded_at", { ascending: false })
    .limit(limit);

  if (deviceId) {
    query = query.eq("device_id", deviceId);
  }

  const { data, error } = await query;

  if (error) {
    return NextResponse.json(
      { error: "Gagal memuat riwayat pembacaan." },
      { status: 500 }
    );
  }

  // Urutkan naik agar siap dipakai grafik.
  return NextResponse.json({
    readings: ((data ?? []) as Reading[]).reverse(),
  });
}
