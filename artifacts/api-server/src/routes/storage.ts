import { eq } from "drizzle-orm";
import { Router, type IRouter } from "express";
import {
  GetPrivateDocumentParams,
  RequestUploadUrlBody,
  RequestUploadUrlResponse,
} from "@workspace/api-zod";
import { db, transcriptRequestsTable, uploadedDocumentsTable } from "@workspace/db";
import { ObjectNotFoundError, ObjectStorageService } from "../lib/objectStorage";
import { requirePrincipal, sendApiError } from "../lib/authorization";
import { asyncRoute } from "../lib/routeHelpers";

const router: IRouter = Router();
const storage = new ObjectStorageService();

const allowedTypes = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
]);

export async function verifyUploadedDocument(
  document: typeof uploadedDocumentsTable.$inferSelect,
) {
  if (!allowedTypes.has(document.contentType)) {
    throw new Error("This file type is not supported.");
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

router.post(
  "/storage/uploads/request-url",
  asyncRoute(async (req, res) => {
    const principal = await requirePrincipal(req, res);
    if (!principal) return;

    const parsed = RequestUploadUrlBody.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, parsed.error.issues[0]?.message ?? "Invalid file details.");
      return;
    }

    const { name, size, contentType, documentType } = parsed.data;
    if (
      documentType === "transcript_scan" &&
      principal.role !== "host" &&
      principal.role !== "admin"
    ) {
      sendApiError(res, 403, "Only transcript staff can upload a completed transcript.");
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

    const isStaff = principal.role === "host" || principal.role === "admin";
    if (!isStaff && document.ownerClerkUserId !== principal.userId) {
      sendApiError(res, 404, "Document not found.");
      return;
    }

    if (document.documentType === "transcript_scan" && !isStaff) {
      const [request] = document.requestId
        ? await db
            .select({ status: transcriptRequestsTable.status })
            .from(transcriptRequestsTable)
            .where(eq(transcriptRequestsTable.id, document.requestId))
            .limit(1)
        : [];
      if (request?.status !== "completed") {
        sendApiError(res, 404, "Document not found.");
        return;
      }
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
      file.createReadStream().on("error", (error) => {
        if (!res.headersSent) {
          sendApiError(res, 502, "Unable to retrieve the private document.");
        } else {
          res.destroy(error);
        }
      }).pipe(res);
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
