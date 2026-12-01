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
  return new S3Client({ forcePathStyle: true });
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
