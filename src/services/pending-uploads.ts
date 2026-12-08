import crypto from "crypto";

export interface PendingUpload {
  bytes: Buffer | null;
  contentType: string | null;
  fileName: string | null;
  createdAt: number;
}

const PENDING_UPLOAD_TTL_MS = 30 * 60_000;
const pendingUploads = new Map<string, PendingUpload>();
const pendingTimers = new Map<string, NodeJS.Timeout>();

function trackExpiry(uploadId: string): void {
  const timer = setTimeout(() => {
    pendingUploads.delete(uploadId);
    pendingTimers.delete(uploadId);
  }, PENDING_UPLOAD_TTL_MS);

  timer.unref?.();
  pendingTimers.set(uploadId, timer);
}

export function createPendingUpload(fileName: string | null, contentType: string | null): string {
  const uploadId = crypto.randomBytes(32).toString("hex");

  pendingUploads.set(uploadId, { bytes: null, contentType, fileName, createdAt: Date.now() });
  trackExpiry(uploadId);

  return uploadId;
}

export function receivePendingUpload(uploadId: string, bytes: Buffer, contentType: string | null): PendingUpload | null {
  const pending = pendingUploads.get(uploadId);

  if (!pending) return null;

  pending.bytes = bytes;
  if (!pending.contentType && contentType) pending.contentType = contentType;

  return pending;
}

export function consumePendingUpload(uploadId: string): PendingUpload | null {
  const pending = pendingUploads.get(uploadId);

  if (!pending || !pending.bytes) return null;

  pendingUploads.delete(uploadId);

  const timer = pendingTimers.get(uploadId);

  if (timer) {
    clearTimeout(timer);
    pendingTimers.delete(uploadId);
  }

  return pending;
}

export function pendingUploadStatus(uploadId: string): "unknown" | "waiting" | "ready" {
  const pending = pendingUploads.get(uploadId);

  if (!pending) return "unknown";

  return pending.bytes ? "ready" : "waiting";
}
