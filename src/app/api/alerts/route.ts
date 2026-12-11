import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { UUID_REGEX } from "@/lib/types";

interface AlertBody {
  id?: string;
  all?: boolean;
}

/**
 * Tandai alert sebagai sudah dibaca.
 * Body: { id: "<uuid>" } untuk satu alert, atau { all: true } untuk semua.
 */
export async function PATCH(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: AlertBody;
  try {
    body = (await request.json()) as AlertBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const admin = createAdminClient();
  let query = admin
    .from("alerts")
    .update({ acknowledged: true })
    .eq("acknowledged", false);

  if (body.all === true) {
    // Semua alert terbuka.
  } else if (typeof body.id === "string" && UUID_REGEX.test(body.id)) {
    query = query.eq("id", body.id);
  } else {
    return NextResponse.json(
      { error: "Sertakan id alert yang valid atau all: true." },
      { status: 400 }
    );
  }

  const { error } = await query;

  if (error) {
    return NextResponse.json(
      { error: "Gagal memperbarui alert." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
