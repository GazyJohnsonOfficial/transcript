import { and, eq, isNull, lt } from "drizzle-orm";
import { Router, type IRouter } from "express";
import {
  GetPrivateDocumentParams,
  RequestUploadUrlBody,
  RequestUploadUrlResponse,
} from "@workspace/api-zod";
import {
  db,
  transcriptRequestsTable,
  uploadedDocumentsTable,
} from "@workspace/db";
import {
  ObjectNotFoundError,
  ObjectStorageService,
} from "../lib/objectStorage";
import { requirePrincipal, sendApiError } from "../lib/authorization";
import { rateLimit } from "../lib/rateLimit";
import { asyncRoute } from "../lib/routeHelpers";

const router: IRouter = Router();
const storage = new ObjectStorageService();
const uploadLimiter = rateLimit({ windowMs: 60 * 60_000, max: 60 });

const allowedTypes = new Set(["application/pdf", "image/jpeg", "image/png"]);
const MAX_APPLICANT_DOCUMENT_BYTES = 5 * 1024 * 1024;
const MAX_TRANSCRIPT_SCAN_BYTES = 20 * 1024 * 1024;

function documentSizeLimit(documentType: string): number {
  return documentType === "transcript_scan"
    ? MAX_TRANSCRIPT_SCAN_BYTES
    : MAX_APPLICANT_DOCUMENT_BYTES;
}

export async function verifyUploadedDocument(
  document: typeof uploadedDocumentsTable.$inferSelect,
) {
  if (!allowedTypes.has(document.contentType)) {
    throw new Error("This file type is not supported.");
  }
  if (
    document.documentType === "transcript_scan" &&
    document.contentType !== "application/pdf"
  ) {
    throw new Error("Completed transcript scans must be PDF files.");
  }
  if (document.sizeBytes > documentSizeLimit(document.documentType)) {
    throw new Error("The uploaded file exceeds the size limit for this document type.");
  }

  const file = await storage.getObjectEntityFile(document.objectPath);
  const [metadata] = await file.getMetadata();
  if (
    Number(metadata.size) !== document.sizeBytes ||
    metadata.contentType !== document.contentType
  ) {
    throw new Error("The uploaded file does not match its declared details.");
  }

  const [bytes] = await file.download();
  const isPdf =
    document.contentType === "application/pdf" &&
    bytes.subarray(0, 5).toString("ascii") === "%PDF-";
  const isPng =
    document.contentType === "image/png" &&
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const isJpeg =
    document.contentType === "image/jpeg" &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff;

  if (!isPdf && !isPng && !isJpeg) {
    throw new Error("The uploaded file does not match its declared file type.");
  }

  return file;
}

const ORPHANED_UPLOAD_TTL_MS = 24 * 60 * 60 * 1000;

export async function cleanupOrphanedUploads(
  now: number = Date.now(),
): Promise<number> {
  const cutoff = new Date(now - ORPHANED_UPLOAD_TTL_MS);
  const orphans = await db
    .select()
    .from(uploadedDocumentsTable)
    .where(
      and(
        isNull(uploadedDocumentsTable.requestId),
        lt(uploadedDocumentsTable.createdAt, cutoff),
      ),
    )
    .limit(100);

  let removed = 0;
  for (const orphan of orphans) {
    try {
      await storage.deleteObjectEntity(orphan.objectPath);
    } catch (error) {
      if (!(error instanceof ObjectNotFoundError)) continue;
    }
    await db
      .delete(uploadedDocumentsTable)
      .where(eq(uploadedDocumentsTable.id, orphan.id));
    removed += 1;
  }
  return removed;
}

router.post(
  "/storage/uploads/request-url",
  uploadLimiter,
  asyncRoute(async (req, res) => {
    const principal = await requirePrincipal(req, res);
    if (!principal) return;

    const parsed = RequestUploadUrlBody.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(
        res,
        400,
        parsed.error.issues[0]?.message ?? "Invalid file details.",
      );
      return;
    }

    const { name, size, contentType, documentType } = parsed.data;
    if (size > documentSizeLimit(documentType)) {
      sendApiError(
        res,
        413,
        documentType === "transcript_scan"
          ? "Completed transcript PDFs must be 20 MB or smaller."
          : "Identity documents and supporting letters must be 5 MB or smaller.",
      );
      return;
    }
    if (documentType === "transcript_scan" && contentType !== "application/pdf") {
      sendApiError(res, 400, "Completed transcript scans must be PDF files.");
      return;
    }
    if (
      documentType === "transcript_scan" &&
      principal.role !== "admin"
    ) {
      sendApiError(
        res,
        403,
        "Only transcript staff can upload a completed transcript.",
      );
      return;
    }

    const uploadURL = await storage.getObjectEntityUploadURL();
    const objectPath = storage.normalizeObjectEntityPath(uploadURL);

    await db.insert(uploadedDocumentsTable).values({
      objectPath,
      ownerClerkUserId: principal.userId,
      documentType,
      originalName: name,
      contentType,
      sizeBytes: size,
    });

    res.status(201).json(
      RequestUploadUrlResponse.parse({
        uploadURL,
        objectPath,
        metadata: { name, size, contentType, documentType },
      }),
    );
  }),
);

router.put(
  "/storage/local-upload/:uploadId",
  uploadLimiter,
  asyncRoute(async (req, res) => {
    if (!storage.isLocalStorageEnabled()) {
      sendApiError(res, 404, "Local uploads are not enabled.");
      return;
    }

    const principal = await requirePrincipal(req, res);
    if (!principal) return;

    const uploadId = Array.isArray(req.params.uploadId)
      ? req.params.uploadId[0]
      : req.params.uploadId;
    if (!/^[\da-f-]{36}$/i.test(uploadId)) {
      sendApiError(res, 400, "Invalid upload identifier.");
      return;
    }

    const objectPath = `/objects/uploads/${uploadId}`;
    const [document] = await db
      .select()
      .from(uploadedDocumentsTable)
      .where(eq(uploadedDocumentsTable.objectPath, objectPath))
      .limit(1);
    if (!document || document.ownerClerkUserId !== principal.userId) {
      sendApiError(res, 404, "Upload not found.");
      return;
    }
    if (req.get("Content-Type") !== document.contentType) {
      sendApiError(res, 400, "Uploaded file content type does not match.");
      return;
    }

    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += bytes.length;
      if (size > document.sizeBytes || size > documentSizeLimit(document.documentType)) {
        req.resume();
        sendApiError(res, 413, "Uploaded file exceeds its declared size.");
        return;
      }
      chunks.push(bytes);
    }
    if (size !== document.sizeBytes) {
      sendApiError(
        res,
        400,
        "Uploaded file size does not match its declaration.",
      );
      return;
    }

    await storage.writeLocalUpload(
      objectPath,
      Buffer.concat(chunks),
      document.contentType,
    );
    res.status(201).end();
  }),
);

router.get(
  "/storage/objects/*objectPath",
  asyncRoute(async (req, res) => {
    const principal = await requirePrincipal(req, res);
    if (!principal) return;

    const params = GetPrivateDocumentParams.safeParse({
      objectPath: Array.isArray(req.params.objectPath)
        ? req.params.objectPath.join("/")
        : req.params.objectPath,
    });
    if (!params.success) {
      sendApiError(res, 400, "Invalid document path.");
      return;
    }

    const rawObjectPath = params.data.objectPath;
    const objectPath = rawObjectPath.startsWith("/objects/")
      ? rawObjectPath
      : rawObjectPath.startsWith("objects/")
        ? `/${rawObjectPath}`
        : `/objects/${rawObjectPath.replace(/^\/+/, "")}`;
    const [document] = await db
      .select()
      .from(uploadedDocumentsTable)
      .where(eq(uploadedDocumentsTable.objectPath, objectPath))
      .limit(1);

    if (!document) {
      sendApiError(res, 404, "Document not found.");
      return;
    }

    const isStaff = principal.role === "admin";
    if (document.documentType === "transcript_scan" && !isStaff) {
      const [request] = document.requestId
        ? await db
            .select({
              status: transcriptRequestsTable.status,
              applicantClerkUserId: transcriptRequestsTable.applicantClerkUserId,
            })
            .from(transcriptRequestsTable)
            .where(eq(transcriptRequestsTable.id, document.requestId))
            .limit(1)
        : [];
      if (
        request?.status !== "completed" ||
        request.applicantClerkUserId !== principal.userId
      ) {
        sendApiError(res, 404, "Document not found.");
        return;
      }
    } else if (!isStaff && document.ownerClerkUserId !== principal.userId) {
      sendApiError(res, 404, "Document not found.");
      return;
    }

    try {
      const file = await storage.getObjectEntityFile(document.objectPath);
      const [metadata] = await file.getMetadata();
      res.setHeader("Content-Type", document.contentType);
      res.setHeader("Content-Length", String(metadata.size));
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      const safeName = document.originalName
        .replace(/[^\w .()-]/g, "_")
        .slice(0, 120);
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${safeName || "document"}"`,
      );
      file
        .createReadStream()
        .on("error", (error) => {
          if (!res.headersSent) {
            sendApiError(res, 502, "Unable to retrieve the private document.");
          } else {
            res.destroy(error);
          }
        })
        .pipe(res);
    } catch (error) {
      if (error instanceof ObjectNotFoundError) {
        sendApiError(res, 404, "Document not found.");
      } else {
        throw error;
      }
    }
  }),
);

export default router;
