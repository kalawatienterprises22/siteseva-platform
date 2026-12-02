import "server-only";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const BUCKET = "siteseva-daily-report-evidence";

function getStorageClient() {
  const endpoint = process.env.AWS_ENDPOINT_URL_S3;
  const region = process.env.AWS_REGION || "ap-southeast-1";
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;

  if (!endpoint || !accessKeyId || !secretAccessKey) {
    throw new Error("Neon Object Storage Preview configuration is incomplete.");
  }

  return new S3Client({
    endpoint,
    region,
    credentials: { accessKeyId, secretAccessKey },
    forcePathStyle: true,
    // Browser PUT uploads must not be forced to send an SDK-generated checksum
    // header that is absent from the signed request.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
}

export async function createNeonObjectUploadUrl(key: string, contentType: string) {
  const client = getStorageClient();
  try {
    return await getSignedUrl(
      client,
      new PutObjectCommand({ Bucket: BUCKET, Key: key, ContentType: contentType }),
      { expiresIn: 300 },
    );
  } finally {
    client.destroy();
  }
}

export async function getNeonObjectMetadata(key: string) {
  const client = getStorageClient();
  try {
    const result = await client.send(new HeadObjectCommand({ Bucket: BUCKET, Key: key }));
    return { size: Number(result.ContentLength || 0), contentType: result.ContentType || "" };
  } finally {
    client.destroy();
  }
}

export async function createNeonObjectDownloadUrl(key: string) {
  const client = getStorageClient();
  try {
    return await getSignedUrl(
      client,
      new GetObjectCommand({
        Bucket: BUCKET,
        Key: key,
        ResponseContentDisposition: "inline",
        ResponseCacheControl: "private, no-store",
      }),
      { expiresIn: 300 },
    );
  } finally {
    client.destroy();
  }
}

export async function deleteNeonObject(key: string) {
  const client = getStorageClient();
  try {
    await client.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }));
  } finally {
    client.destroy();
  }
}
