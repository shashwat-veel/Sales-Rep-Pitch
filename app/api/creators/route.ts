import type { NextRequest } from "next/server";
import { parseHandles, toSoftUserCsv } from "@/lib/analyze";
import { currentActor } from "@/lib/session";
import { buildReport, creatorCsvRows } from "@/lib/report";

/** Creator request list as a CSV the data team can upload through the existing soft-user import. */
export async function GET(req: NextRequest) {
  if (!(await currentActor())) return new Response("Sign in first", { status: 401 });
  const [brand] = parseHandles(req.nextUrl.searchParams.get("brand"));
  if (!brand) return new Response("Missing or invalid brand handle", { status: 400 });
  const competitors = parseHandles(req.nextUrl.searchParams.get("competitors")).filter((h) => h !== brand).slice(0, 3);

  const report = await buildReport(brand, competitors);
  return new Response(toSoftUserCsv(creatorCsvRows(report)), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="creator-requests-${brand}.csv"`,
    },
  });
}
