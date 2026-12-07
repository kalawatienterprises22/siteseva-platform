import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const make = (params.get("make") || "").trim().slice(0, 80);
  const model = (params.get("model") || "").trim().slice(0, 100);
  const serial = (params.get("serial") || "").trim().slice(0, 100);
  const q = (params.get("q") || "").trim().slice(0, 100);
  if (!make && !model && !serial && !q) {
    return NextResponse.json({ items: [], message: "मशीन मॉडल, सीरियल नंबर या पार्ट नंबर डालें।" });
  }
  try {
    const result = await getDb().query(
      `SELECT id, make, model, part_number, part_name, description, image_url, diagram_url,
              diagram_part_label, serial_range_note, source_name, verification_status,
              CASE
                WHEN $3 <> '' AND serial_numbers @> ARRAY[$3]::text[] AND verification_status = 'VERIFIED' THEN 'EXACT_SERIAL_VERIFIED'
                WHEN $3 <> '' AND serial_range_note IS NOT NULL THEN 'SERIAL_RANGE_CONFIRMATION_REQUIRED'
                WHEN verification_status = 'VERIFIED' THEN 'MODEL_VERIFIED'
                ELSE 'NOT_VERIFIED'
              END AS compatibility
         FROM spare_parts_catalog
        WHERE status = 'APPROVED'
          AND ($1 = '' OR make ILIKE '%' || $1 || '%')
          AND ($2 = '' OR model ILIKE '%' || $2 || '%')
          AND ($4 = '' OR part_number ILIKE '%' || $4 || '%' OR part_name ILIKE '%' || $4 || '%' OR description ILIKE '%' || $4 || '%')
        ORDER BY
          CASE WHEN $4 <> '' AND part_number ILIKE $4 THEN 0
               WHEN $4 <> '' AND part_number ILIKE $4 || '%' THEN 1 ELSE 2 END,
          part_number
        LIMIT 60`,
      [make, model, serial, q],
    );
    return NextResponse.json({ items: result.rows }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Parts Finder अभी उपलब्ध नहीं है।" }, { status: 503 });
  }
}
