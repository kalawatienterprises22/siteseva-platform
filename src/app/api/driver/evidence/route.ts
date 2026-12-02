import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import {
  createNeonObjectDownloadUrl,
  createNeonObjectUploadUrl,
  deleteNeonObject,
  getNeonObjectMetadata,
} from "@/lib/neon-object-storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_PHOTOS = 5;
const TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function originAllowed(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  try {
    return Boolean(origin && host && new URL(origin).host === host);
  } catch {
    return false;
  }
}

function validId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value);
}

function ownedObjectKey(key: unknown, assignmentId: string, workDate: string, userId: string) {
  if (typeof key !== "string") return false;
  const prefix = `daily-reports/${assignmentId}/${workDate}/${userId}/`;
  return key.startsWith(prefix) && /^[0-9a-f-]{36}\.(jpg|png|webp)$/i.test(key.slice(prefix.length));
}

async function setUserContext(client: PoolClient, userId: string) {
  await client.query(
    "SELECT set_config('app.user_id',$1,true),set_config('app.is_super_admin','false',true)",
    [userId],
  );
}

export async function POST(request: NextRequest) {
  if (!originAllowed(request)) {
    return NextResponse.json({ error: "अनुमति नहीं है।" }, { status: 403 });
  }
  const user = await getCurrentUser();
  if (!user || !user.roles.includes("DRIVER")) {
    return NextResponse.json({ error: "केवल Driver फोटो अपलोड कर सकता है।" }, { status: 403 });
  }
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || (body.action !== "presign" && body.action !== "complete")) {
    return NextResponse.json({ error: "Upload request गलत है।" }, { status: 400 });
  }

  const assignmentId = body.assignmentId;
  const workDate = body.workDate;
  if (!validId(assignmentId) || typeof workDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(workDate)) {
    return NextResponse.json({ error: "मशीन और काम की तारीख जरूरी हैं।" }, { status: 400 });
  }

  if (body.action === "presign") {
    const contentType = body.contentType;
    const size = Number(body.size);
    const ext = typeof contentType === "string" ? TYPES[contentType] : undefined;
    if (!ext || !Number.isInteger(size) || size < 1 || size > MAX_BYTES) {
      return NextResponse.json({ error: "केवल JPG, PNG या WEBP फोटो (अधिकतम 8 MB) अपलोड करें।" }, { status: 400 });
    }

    const client = await getDb().connect();
    try {
      await client.query("BEGIN");
      await setUserContext(client, user.id);
      const assignment = await client.query(
        "SELECT id FROM machine_assignments WHERE id=$1 AND driver_user_id=$2 AND status='ACTIVE' FOR SHARE",
        [assignmentId, user.id],
      );
      if (!assignment.rowCount) {
        await client.query("ROLLBACK");
        return NextResponse.json({ error: "यह मशीन अभी आपके नाम Active Assign नहीं है।" }, { status: 403 });
      }
      const count = await client.query(
        "SELECT count(*)::int AS total FROM driver_report_evidence WHERE assignment_id=$1 AND driver_user_id=$2 AND work_date=$3",
        [assignmentId, user.id, workDate],
      );
      if (Number(count.rows[0]?.total || 0) >= MAX_PHOTOS) {
        await client.query("ROLLBACK");
        return NextResponse.json({ error: "एक Daily Report में अधिकतम 5 फोटो जोड़ सकते हैं।" }, { status: 409 });
      }
      await client.query("COMMIT");
      const key = `daily-reports/${assignmentId}/${workDate}/${user.id}/${randomUUID()}.${ext}`;
      const uploadUrl = await createNeonObjectUploadUrl(key, contentType as string);
      return NextResponse.json({ ok: true, key, uploadUrl, expiresIn: 300 });
    } catch {
      await client.query("ROLLBACK").catch(() => undefined);
      return NextResponse.json({ error: "फोटो अपलोड तैयार नहीं हो सका।" }, { status: 503 });
    } finally {
      client.release();
    }
  }

  const key = body.key;
  const contentType = body.contentType;
  const size = Number(body.size);
  if (typeof key !== "string" || !ownedObjectKey(key, assignmentId, workDate, user.id) ||
      typeof contentType !== "string" || !TYPES[contentType] ||
      !Number.isInteger(size) || size < 1 || size > MAX_BYTES) {
    return NextResponse.json({ error: "फोटो विवरण मान्य नहीं है।" }, { status: 400 });
  }

  let metadata: { size: number; contentType: string };
  try {
    metadata = await getNeonObjectMetadata(key);
  } catch {
    return NextResponse.json({ error: "अपलोड की गई फोटो नहीं मिली।" }, { status: 400 });
  }
  if (metadata.size !== size || metadata.contentType !== contentType) {
    await deleteNeonObject(key).catch(() => undefined);
    return NextResponse.json({ error: "फोटो का आकार या प्रकार मेल नहीं खाता।" }, { status: 400 });
  }

  const client = await getDb().connect();
  try {
    await client.query("BEGIN");
    await setUserContext(client, user.id);
    const assignment = await client.query(
      "SELECT id FROM machine_assignments WHERE id=$1 AND driver_user_id=$2 AND status='ACTIVE' FOR UPDATE",
      [assignmentId, user.id],
    );
    if (!assignment.rowCount) {
      await client.query("ROLLBACK");
      await deleteNeonObject(key).catch(() => undefined);
      return NextResponse.json({ error: "यह मशीन अब आपके नाम Active Assign नहीं है।" }, { status: 403 });
    }
    const existing = await client.query(
      "SELECT id,created_at,mime_type,size_bytes FROM driver_report_evidence WHERE object_key=$1 AND driver_user_id=$2",
      [key, user.id],
    );
    if (existing.rowCount) {
      await client.query("COMMIT");
      return NextResponse.json({ ok: true, evidence: existing.rows[0], duplicate: true });
    }
    const count = await client.query(
      "SELECT count(*)::int AS total FROM driver_report_evidence WHERE assignment_id=$1 AND driver_user_id=$2 AND work_date=$3",
      [assignmentId, user.id, workDate],
    );
    if (Number(count.rows[0]?.total || 0) >= MAX_PHOTOS) {
      await client.query("ROLLBACK");
      await deleteNeonObject(key).catch(() => undefined);
      return NextResponse.json({ error: "एक Daily Report में अधिकतम 5 फोटो जोड़ सकते हैं।" }, { status: 409 });
    }
    const saved = await client.query(
      "INSERT INTO driver_report_evidence(assignment_id,driver_user_id,work_date,object_key,mime_type,size_bytes) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,created_at,mime_type,size_bytes",
      [assignmentId, user.id, workDate, key, contentType, size],
    );
    await client.query("COMMIT");
    return NextResponse.json({ ok: true, evidence: saved.rows[0] }, { status: 201 });
  } catch {
    await client.query("ROLLBACK").catch(() => undefined);
    await deleteNeonObject(key).catch(() => undefined);
    return NextResponse.json({ error: "फोटो अपलोड नहीं हो सकी।" }, { status: 503 });
  } finally {
    client.release();
  }
}

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "लॉगिन जरूरी है।" }, { status: 401 });
  const id = request.nextUrl.searchParams.get("id");
  if (!validId(id)) return NextResponse.json({ error: "फोटो ID गलत है।" }, { status: 400 });

  const client = await getDb().connect();
  try {
    await client.query("BEGIN");
    await client.query(
      "SELECT set_config('app.user_id',$1,true),set_config('app.is_super_admin',$2,true)",
      [user.id, user.roles.includes("SUPER_ADMIN") ? "true" : "false"],
    );
    const row = await client.query("SELECT object_key FROM driver_report_evidence WHERE id=$1", [id]);
    if (!row.rowCount) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "फोटो नहीं मिली या देखने की अनुमति नहीं है।" }, { status: 404 });
    }
    await client.query("COMMIT");
    const url = await createNeonObjectDownloadUrl(row.rows[0].object_key);
    // Proxy private evidence through this same-origin route so the browser does not
    // need to resolve the Neon Storage hostname directly.
    const upstream = await fetch(url, { cache: "no-store", redirect: "error" });
    if (!upstream.ok || !upstream.body) {
      return NextResponse.json({ error: "फोटो Storage से प्राप्त नहीं हो सकी।" }, { status: 502 });
    }
    const headers = new Headers({
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Type": upstream.headers.get("content-type") || "application/octet-stream",
    });
    const contentLength = upstream.headers.get("content-length");
    if (contentLength) headers.set("Content-Length", contentLength);
    return new Response(upstream.body, { status: 200, headers });
  } catch {
    await client.query("ROLLBACK").catch(() => undefined);
    return NextResponse.json({ error: "फोटो नहीं खुल सकी।" }, { status: 503 });
  } finally {
    client.release();
  }
}
