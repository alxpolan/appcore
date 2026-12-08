import { Router } from "express";
import express from "express";
import { logger } from "../../config";
import { receivePendingUpload } from "../../services/pending-uploads";

export const uploadsRouter = Router();

uploadsRouter.put("/:uploadId", express.raw({ type: "*/*", limit: "500mb" }), (req, res) => {
  if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
    res.status(400).json({ error: "Empty request body" });

    return;
  }

  const contentType = req.get("content-type") ?? null;
  const pending = receivePendingUpload(req.params.uploadId as string, req.body, contentType);

  if (!pending) {
    res.status(404).json({ error: "Unknown or expired upload — call create_upload again" });

    return;
  }

  logger.info(`[uploads] received ${req.body.length} bytes for upload ${req.params.uploadId}`);
  res.json({ ok: true, bytes: req.body.length });
});
