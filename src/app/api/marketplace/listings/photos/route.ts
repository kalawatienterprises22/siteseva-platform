import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { createNeonObjectDownloadUrl, createNeonObjectUploadUrl, deleteNeonObject, getNeonObjectMetadata } from "@/lib/neon-object-storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_PHOTOS = 5;
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

function originAllowed(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  try { return Boolean(origin && host && new URL(origin).host === host); } catch { return false; }
}

export async function POST(request: NextRequest) {
  if (!originAllowed(request)) return NextResponse.json({ error: "अनुमति नहीं है।" }, { status: 403 });
  const user = await getCurrentUser();
  if (!user || !user.roles.some((r) => ["MACHINE_OWNER", "CONTRACTOR", "SUPER_ADMIN"].includes(r))) {
    return NextResponse.json({ error: "केवल अधिकृत मशीन मालिक फोटो अपलोड कर सकता है।" }, { status: 403 });
  }
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || (body.action !== "presign" && body.action !== "complete") ||
      typeof body.listingId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.listingId)) {
    return NextResponse.json({ error: "फोटो अपलोड अनुरोध गलत है।" }, { status: 400 });
  }
  const db = getDb();
  if (body.action === "presign") {
    const contentType = body.contentType;
    const size = Number(body.size);
    const ext = typeof contentType === "string" ? TYPES[contentType] : undefined;
    if (!ext || !Number.isInteger(size) || size < 1 || size > MAX_BYTES) {
      return NextResponse.json({ error: "केवल JPG, PNG या WEBP फोटो (हर फोटो अधिकतम 8 MB) अपलोड करें।" }, { status: 400 });
    }
    const client = await db.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT set_config('app.user_id',$1,true),set_config('app.is_super_admin',$2,true)", [user.id, user.roles.includes("SUPER_ADMIN") ? "true" : "false"]);
      const listing = await client.query("SELECT id FROM marketplace_listings WHERE id=$1 AND (owner_user_id=$2 OR $3::boolean) FOR SHARE", [body.listingId, user.id, user.roles.includes("SUPER_ADMIN")]);
      if (!listing.rowCount) { await client.query("ROLLBACK"); return NextResponse.json({ error: "यह लिस्टिंग आपके खाते की नहीं है।" }, { status: 403 }); }
      const count = await client.query("SELECT count(*)::int AS total FROM marketplace_listing_photos WHERE listing_id=$1", [body.listingId]);
      if (Number(count.rows[0]?.total || 0) >= MAX_PHOTOS) { await client.query("ROLLBACK"); return NextResponse.json({ error: "एक मशीन में अधिकतम 5 फोटो जोड़ सकते हैं।" }, { status: 409 }); }
      await client.query("COMMIT");
      const key = `machine-listings/${body.listingId}/${user.id}/${randomUUID()}.${ext}`;
      const uploadUrl = await createNeonObjectUploadUrl(key, contentType as string);
      return NextResponse.json({ ok: true, key, uploadUrl, expiresIn: 300 });
    } catch {
      await client.query("ROLLBACK").catch(() => undefined);
      return NextResponse.json({ error: "फोटो अपलोड तैयार नहीं हो सका।" }, { status: 503 });
    } finally { client.release(); }
  }

  const key = body.key;
  const contentType = body.contentType;
  const size = Number(body.size);
  const prefix = `machine-listings/${body.listingId}/${user.id}/`;
  if (typeof key !== "string" || !key.startsWith(prefix) || !/^[0-9a-f-]{36}\.(jpg|png|webp)$/i.test(key.slice(prefix.length)) ||
      typeof contentType !== "string" || !TYPES[contentType] || !Number.isInteger(size) || size < 1 || size > MAX_BYTES) {
    return NextResponse.json({ error: "फोटो विवरण मान्य नहीं है।" }, { status: 400 });
  }
  let metadata: { size: number; contentType: string };
  try { metadata = await getNeonObjectMetadata(key); }
  catch { return NextResponse.json({ error: "अपलोड की गई फोटो नहीं मिली।" }, { status: 400 }); }
  if (metadata.size !== size || metadata.contentType !== contentType) {
    await deleteNeonObject(key).catch(() => undefined);
    return NextResponse.json({ error: "फोटो का आकार या प्रकार मेल नहीं खाता।" }, { status: 400 });
  }
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.user_id',$1,true),set_config('app.is_super_admin',$2,true)", [user.id, user.roles.includes("SUPER_ADMIN") ? "true" : "false"]);
    const listing = await client.query("SELECT id FROM marketplace_listings WHERE id=$1 AND (owner_user_id=$2 OR $3::boolean) FOR UPDATE", [body.listingId, user.id, user.roles.includes("SUPER_ADMIN")]);
    if (!listing.rowCount) {
      await client.query("ROLLBACK"); await deleteNeonObject(key).catch(() => undefined);
      return NextResponse.json({ error: "यह लिस्टिंग आपके खाते की नहीं है।" }, { status: 403 });
    }
    const existing = await client.query("SELECT id FROM marketplace_listing_photos WHERE listing_id=$1 AND object_key=$2", [body.listingId, key]);
    if (existing.rowCount) { await client.query("COMMIT"); return NextResponse.json({ ok: true, photoId: existing.rows[0].id, duplicate: true }); }
    const count = await client.query("SELECT count(*)::int AS total FROM marketplace_listing_photos WHERE listing_id=$1", [body.listingId]);
    if (Number(count.rows[0]?.total || 0) >= MAX_PHOTOS) {
      await client.query("ROLLBACK"); await deleteNeonObject(key).catch(() => undefined);
      return NextResponse.json({ error: "एक मशीन में अधिकतम 5 फोटो जोड़ सकते हैं।" }, { status: 409 });
    }
    const saved = await client.query("INSERT INTO marketplace_listing_photos(listing_id,object_key,sort_order) VALUES($1,$2,(SELECT count(*) FROM marketplace_listing_photos WHERE listing_id=$1)) RETURNING id", [body.listingId, key]);
    await client.query("COMMIT");
    return NextResponse.json({ ok: true, photoId: saved.rows[0].id }, { status: 201 });
  } catch {
    await client.query("ROLLBACK").catch(() => undefined); await deleteNeonObject(key).catch(() => undefined);
    return NextResponse.json({ error: "फोटो सेव नहीं हो सकी।" }, { status: 503 });
  } finally { client.release(); }
}

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "लॉगिन जरूरी है।" }, { status: 401 });
  const id = request.nextUrl.searchParams.get("id");
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "फोटो ID गलत है।" }, { status: 400 });
  const client = await getDb().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.user_id',$1,true),set_config('app.is_super_admin',$2,true)", [user.id, user.roles.includes("SUPER_ADMIN") ? "true" : "false"]);
    const result = await client.query("SELECT p.object_key FROM marketplace_listing_photos p JOIN marketplace_listings l ON l.id=p.listing_id WHERE p.id=$1 AND (l.status='APPROVED' OR l.owner_user_id=$2 OR $3::boolean)", [id, user.id, user.roles.includes("SUPER_ADMIN")]);
    if (!result.rowCount) { await client.query("ROLLBACK"); return NextResponse.json({ error: "फोटो उपलब्ध नहीं है या अनुमति नहीं है।" }, { status: 404 }); }
    await client.query("COMMIT");
    const url = await createNeonObjectDownloadUrl(result.rows[0].object_key);
    // Proxy the private object through this same-origin route. This avoids requiring
    // the user's browser/DNS resolver to reach the Neon storage hostname directly.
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
  } finally { client.release(); }
}
