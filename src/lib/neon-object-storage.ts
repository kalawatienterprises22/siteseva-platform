import "server-only";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

const BUCKET = "siteseva-daily-report-evidence";

// Neon injects the AWS_* credentials and endpoint for this branch.
// Neon requires path-style S3 addressing.
function getStorageClient() {
  return new S3Client({ forcePathStyle: true });
}

export async function neonObjectRequest(
  method: "PUT" | "GET" | "DELETE",
  key: string,
  body?: Buffer,
  contentType?: string,
): Promise<Response> {
  const client = getStorageClient();
  try {
    if (method === "PUT") {
      await client.send(new PutObjectCommand({
        Bucket: BUCKET,
        Key: key,
        Body: body,
        ContentType: contentType,
      }));
      return new Response(null, { status: 200 });
    }
    if (method === "DELETE") {
      await client.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }));
      return new Response(null, { status: 204 });
    }
    const result = await client.send(new GetObjectCommand({ Bucket: BUCKET, Key: key }));
    if (!result.Body) return new Response(null, { status: 404 });
    const bytes = await result.Body.transformToByteArray();
    return new Response(Buffer.from(bytes), {
      status: 200,
      headers: result.ContentType ? { "Content-Type": result.ContentType } : undefined,
    });
  } catch (error) {
    const status = typeof error === "object" && error !== null && "$metadata" in error
      ? Number((error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode)
      : 503;
    return new Response(null, { status: status >= 400 && status <= 599 ? status : 503 });
  } finally {
    client.destroy();
  }
}
