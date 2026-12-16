import type { NextRequest } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { createAdminClient } from "@/utils/supabase/admin";

export const dynamic = "force-dynamic";

type WaitlistExportRow = {
  email: string;
  role: string | null;
  source: string | null;
  created_at: string;
};

function csvCell(value: unknown): string {
  let text = String(value ?? "");
  // Stop spreadsheet formula injection.
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export async function GET(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return new Response("Unauthorized", { status: 401 });
  }

  const search = (request.nextUrl.searchParams.get("q") ?? "")
    .trim()
    .replace(/[%_,]/g, " ")
    .trim()
    .slice(0, 120);

  const admin = await createAdminClient();
  const allRows: WaitlistExportRow[] = [];

  for (let from = 0; from < 10_000; from += 1000) {
    let query = admin
      .from("waitlist_signups")
      .select("email, role, source, created_at")
      .order("created_at", { ascending: false })
      .range(from, from + 999);

    if (search) {
      query = query.ilike("email", `%${search}%`);
    }

    const { data, error } = await query;
    if (error) {
      return new Response(`Could not export waitlist: ${error.message}`, { status: 500 });
    }

    const batch = (data ?? []) as WaitlistExportRow[];
    allRows.push(...batch);
    if (batch.length < 1000) break;
  }

  const header = ["Email", "Role", "Source", "Signed up (UTC)"];
  const lines = [
    header.map(csvCell).join(","),
    ...allRows.map((row) =>
      [
        row.email,
        row.role || "applicant",
        row.source || "waitlist",
        row.created_at ? new Date(row.created_at).toISOString() : "",
      ]
        .map(csvCell)
        .join(","),
    ),
  ];

  const date = new Date().toISOString().slice(0, 10);
  return new Response(`\uFEFF${lines.join("\r\n")}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="jomp-waitlist-${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
