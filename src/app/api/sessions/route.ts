import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { DEVICE_ID_REGEX, type Session } from "@/lib/types";

const MAX_LIMIT = 500;
const DEFAULT_LIMIT = 50;

/**
 * Rentang bulan kalender WIB (`YYYY-MM`) dalam UTC.
 * Contoh: "2026-12" -> 2026-11-30T17:00:00Z s.d. 2026-12-31T17:00:00Z
 */
function getMonthRangeUtc(month: string): { start: string; end: string } | null {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!match) return null;

  const year = Number(match[1]);
  const monthNumber = Number(match[2]);
  const nextMonth = monthNumber === 12 ? 1 : monthNumber + 1;
  const nextYear = monthNumber === 12 ? year + 1 : year;

  const start = new Date(`${month}-01T00:00:00+07:00`);
  const end = new Date(
    `${nextYear}-${String(nextMonth).padStart(2, "0")}-01T00:00:00+07:00`
  );

  return { start: start.toISOString(), end: end.toISOString() };
}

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
  const month = searchParams.get("month");
  const limitParam = Number(searchParams.get("limit") ?? DEFAULT_LIMIT);

  const limit = Number.isFinite(limitParam)
    ? Math.min(MAX_LIMIT, Math.max(1, Math.trunc(limitParam)))
    : DEFAULT_LIMIT;

  if (deviceId !== null && !DEVICE_ID_REGEX.test(deviceId)) {
    return NextResponse.json({ error: "Invalid deviceId" }, { status: 400 });
  }

  const admin = createAdminClient();
  let query = admin
    .from("sessions")
    .select("*")
    .order("started_at", { ascending: false })
    .limit(limit);

  if (deviceId) {
    query = query.eq("device_id", deviceId);
  }

  if (month) {
    const range = getMonthRangeUtc(month);
    if (!range) {
      return NextResponse.json(
        { error: "Format bulan harus YYYY-MM" },
        { status: 400 }
      );
    }
    query = query.gte("started_at", range.start).lt("started_at", range.end);
  }

  const { data, error } = await query;

  if (error) {
    return NextResponse.json(
      { error: "Gagal memuat riwayat sesi." },
      { status: 500 }
    );
  }

  return NextResponse.json({ sessions: (data ?? []) as Session[] });
}
