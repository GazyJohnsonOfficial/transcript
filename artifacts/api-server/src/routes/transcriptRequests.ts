import { randomUUID } from "node:crypto";
import {
  and,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  ne,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import { Router, type IRouter } from "express";
import {
  AssignStaffRoleBody,
  AssignStaffRoleResponse,
  CancelTranscriptRequestResponse,
  CreateDeliveryRateBody,
  CreateDeliveryRateResponse,
  CreateTranscriptRequestBody,
  CreateTranscriptRequestResponse,
  GetAdminPricingResponse,
  GetDashboardSummaryResponse,
  GetRequestQuoteQueryParams,
  GetRequestQuoteResponse,
  GetRequestTimelineParams,
  GetRequestTimelineResponse,
  GetTranscriptRequestParams,
  GetTranscriptRequestResponse,
  ListDeliveryRatesResponse,
  ListHostQueueQueryParams,
  ListHostQueueResponse,
  ListMyRequestsResponse,
  ListStaffAccountsResponse,
  ListTranscriptServicesResponse,
  UpdateDeliveryRateBody,
  UpdateDeliveryRateParams,
  UpdateDeliveryRateResponse,
  UpdateRequestStatusBody,
  UpdateRequestStatusParams,
  UpdateRequestStatusResponse,
  UpdateServicePricingBody,
  UpdateServicePricingParams,
  UpdateServicePricingResponse,
  UpdateStaffRoleBody,
  UpdateStaffRoleParams,
  UpdateStaffRoleResponse,
} from "@workspace/api-zod";
import {
  deliveryRatesTable,
  db,
  requestStatusHistoryTable,
  transcriptRequestsTable,
  transcriptServicesTable,
  uploadedDocumentsTable,
  userRolesTable,
  type TranscriptRequestRecord,
} from "@workspace/db";
import {
  findClerkUserByEmail,
  requirePrincipal,
  sendApiError,
  type AccountRole,
} from "../lib/authorization";
import { ApiError, asyncRoute } from "../lib/routeHelpers";
import { verifyUploadedDocument } from "./storage";

const router: IRouter = Router();
const STAFF_ROLES = ["host", "admin"] as const;
const SETUP_SERVICES = [
  {
    type: "academic" as const,
    name: "Academic transcript",
    description: "Official academic record issued by Takoradi Technical University.",
  },
  {
    type: "english_proficiency" as const,
    name: "English proficiency letter",
    description: "University-issued confirmation of English-language instruction.",
  },
  {
    type: "foreign_transcript" as const,
    name: "Foreign transcript",
    description: "Transcript request for an institution outside Ghana.",
  },
];

function pesewasToGhs(amount: number | null): number | null {
  return amount === null ? null : Number((amount / 100).toFixed(2));
}

function ghsToPesewas(amount: number): number {
  if (!Number.isFinite(amount) || Math.round(amount * 100) !== amount * 100) {
    throw new ApiError(400, "Prices must be a valid amount with no more than two decimal places.");
  }
  const value = Math.round(amount * 100);
  if (!Number.isSafeInteger(value)) {
    throw new ApiError(400, "Price is outside the supported range.");
  }
  return value;
}

async function ensureServiceCatalog() {
  await db
    .insert(transcriptServicesTable)
    .values(
      SETUP_SERVICES.map((service) => ({
        ...service,
        unitPricePesewas: null,
        expectedDaysMin: null,
        expectedDaysMax: null,
        active: false,
      })),
    )
    .onConflictDoNothing();
}

function serviceToApi(row: typeof transcriptServicesTable.$inferSelect) {
  return {
    type: row.type,
    name: row.name,
    description: row.description,
    priceGhs: pesewasToGhs(row.unitPricePesewas),
    currency: "GHS" as const,
    expectedDaysMin: row.expectedDaysMin,
    expectedDaysMax: row.expectedDaysMax,
    active: row.active,
  };
}

function rateToApi(row: typeof deliveryRatesTable.$inferSelect) {
  return {
    regionKey: row.regionKey,
    regionName: row.regionName,
    feeGhs: pesewasToGhs(row.feePesewas)!,
    expectedDaysMin: row.expectedDaysMin,
    expectedDaysMax: row.expectedDaysMax,
    active: row.active,
  };
}

function staffAccountToApi(row: typeof userRolesTable.$inferSelect) {
  return {
    clerkUserId: row.clerkUserId,
    email: row.email,
    role: row.role,
  };
}

async function setAccountRole(
  clerkUserId: string,
  email: string | null,
  role: AccountRole,
  actorUserId: string,
  createIfMissing = false,
) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(126903047, 1)`);
    if (createIfMissing) {
      await tx
        .insert(userRolesTable)
        .values({ clerkUserId, email, role: "applicant" })
        .onConflictDoNothing();
    }

    const [target] = await tx
      .select()
      .from(userRolesTable)
      .where(eq(userRolesTable.clerkUserId, clerkUserId))
      .for("update")
      .limit(1);
    if (!target) throw new ApiError(404, "Staff account not found.");

    if (target.clerkUserId === actorUserId && target.role !== role) {
      throw new ApiError(409, "You cannot change your own access role.");
    }

    if (target.role === "admin" && role !== "admin") {
      const administrators = await tx
        .select({ clerkUserId: userRolesTable.clerkUserId })
        .from(userRolesTable)
        .where(eq(userRolesTable.role, "admin"))
        .for("update");
      if (administrators.length <= 1) {
        throw new ApiError(409, "The last administrator cannot be removed.");
      }
    }

    if (role === "host") {
      const [currentHost] = await tx
        .select({ clerkUserId: userRolesTable.clerkUserId })
        .from(userRolesTable)
        .where(eq(userRolesTable.role, "host"))
        .for("update")
        .limit(1);
      if (currentHost && currentHost.clerkUserId !== clerkUserId) {
        await tx
          .update(userRolesTable)
          .set({ role: "applicant", updatedAt: new Date() })
          .where(eq(userRolesTable.clerkUserId, currentHost.clerkUserId));
      }
    }

    const [updated] = await tx
      .update(userRolesTable)
      .set({ email: email ?? target.email, role, updatedAt: new Date() })
      .where(eq(userRolesTable.clerkUserId, clerkUserId))
      .returning();
    if (!updated) throw new ApiError(404, "Staff account not found.");
    return updated;
  });
}

function requestToApi(
  row: TranscriptRequestRecord,
  documents: (typeof uploadedDocumentsTable.$inferSelect)[],
) {
  const linkedDocuments = documents.filter((document) => document.requestId === row.id);
  return {
    id: row.id,
    trackingCode: row.trackingCode,
    status: row.status,
    transcriptType: row.transcriptType,
    copyCount: row.copyCount,
    deliveryMethod: row.deliveryMethod,
    deliveryRegion: row.deliveryRegion,
    studentName: row.studentName,
    studentIndex: row.studentIndex,
    studentCategory: row.studentCategory,
    programme: row.programme,
    department: row.department,
    applicantStatus: row.applicantStatus,
    admissionYear: row.admissionYear,
    completionYear: row.completionYear,
    phone: row.phone,
    reason: row.reason,
    identityObjectPath:
      linkedDocuments.find((document) => document.documentType === "identity")
        ?.objectPath ?? "",
    supportingObjectPath:
      linkedDocuments.find(
        (document) => document.documentType === "supporting_letter",
      )?.objectPath ?? null,
    foreignInstitution: row.foreignInstitution,
    foreignCountry: row.foreignCountry,
    recipientName: row.recipientName,
    recipientPhone: row.recipientPhone,
    deliveryCity: row.deliveryCity,
    deliveryAddress: row.deliveryAddress,
    serviceFeeGhs: pesewasToGhs(row.serviceFeePesewas)!,
    deliveryFeeGhs: pesewasToGhs(row.deliveryFeePesewas)!,
    totalGhs: pesewasToGhs(row.totalPesewas)!,
    currency: "GHS" as const,
    courierName: row.courierName,
    courierTrackingNumber: row.courierTrackingNumber,
    issueReason: row.issueReason,
    transcriptObjectPath: row.transcriptObjectPath,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

async function requestsToApi(rows: TranscriptRequestRecord[]) {
  if (rows.length === 0) return [];
  const documents = await db
    .select()
    .from(uploadedDocumentsTable)
    .where(
      inArray(
        uploadedDocumentsTable.requestId,
        rows.map((row) => row.id),
      ),
    );
  return rows.map((row) => requestToApi(row, documents));
}

async function getVisibleRequest(
  id: string,
  userId: string,
  role: AccountRole,
) {
  const [row] = await db
    .select()
    .from(transcriptRequestsTable)
    .where(eq(transcriptRequestsTable.id, id))
    .limit(1);

  if (!row || (role === "applicant" && row.applicantClerkUserId !== userId)) {
    return null;
  }

  return row;
}

async function getRequestDocuments(requestId: string) {
  return db
    .select()
    .from(uploadedDocumentsTable)
    .where(eq(uploadedDocumentsTable.requestId, requestId));
}

async function getConfiguredQuote(
  transcriptType: "academic" | "english_proficiency" | "foreign_transcript",
  copyCount: number,
  deliveryMethod: "digital" | "courier",
  deliveryRegion?: string,
) {
  await ensureServiceCatalog();
  const [service] = await db
    .select()
    .from(transcriptServicesTable)
    .where(eq(transcriptServicesTable.type, transcriptType))
    .limit(1);

  if (
    !service ||
    !service.active ||
    service.unitPricePesewas === null ||
    service.unitPricePesewas < 0
  ) {
    throw new ApiError(
      409,
      "This transcript service is not accepting requests until its price and turnaround are configured.",
    );
  }

  let deliveryFeePesewas = 0;
  let normalizedRegion: string | null = null;
  if (deliveryMethod === "courier") {
    if (!deliveryRegion) {
      throw new ApiError(400, "Choose a courier delivery region.");
    }
    const [rate] = await db
      .select()
      .from(deliveryRatesTable)
      .where(
        and(
          eq(deliveryRatesTable.regionKey, deliveryRegion),
          eq(deliveryRatesTable.active, true),
        ),
      )
      .limit(1);
    if (!rate) {
      throw new ApiError(400, "The selected courier region is not currently available.");
    }
    deliveryFeePesewas = rate.feePesewas;
    normalizedRegion = rate.regionKey;
  } else if (deliveryRegion) {
    throw new ApiError(400, "A delivery region is only valid for courier delivery.");
  }

  const serviceFeePesewas = service.unitPricePesewas * copyCount;
  const totalPesewas = serviceFeePesewas + deliveryFeePesewas;
  if (!Number.isSafeInteger(totalPesewas)) {
    throw new ApiError(400, "The quoted amount is outside the supported range.");
  }

  return {
    transcriptType,
    copyCount,
    deliveryMethod,
    deliveryRegion: normalizedRegion,
    serviceFeePesewas,
    deliveryFeePesewas,
    totalPesewas,
  };
}

function quoteToApi(
  quote: Awaited<ReturnType<typeof getConfiguredQuote>>,
) {
  return {
    transcriptType: quote.transcriptType,
    copyCount: quote.copyCount,
    deliveryMethod: quote.deliveryMethod,
    deliveryRegion: quote.deliveryRegion,
    serviceFeeGhs: pesewasToGhs(quote.serviceFeePesewas)!,
    deliveryFeeGhs: pesewasToGhs(quote.deliveryFeePesewas)!,
    totalGhs: pesewasToGhs(quote.totalPesewas)!,
    currency: "GHS" as const,
  };
}

router.get(
  "/services",
  asyncRoute(async (_req, res) => {
    await ensureServiceCatalog();
    const rows = await db
      .select()
      .from(transcriptServicesTable)
      .orderBy(transcriptServicesTable.type);
    res.json(ListTranscriptServicesResponse.parse(rows.map(serviceToApi)));
  }),
);

router.get(
  "/delivery-rates",
  asyncRoute(async (_req, res) => {
    const rows = await db
      .select()
      .from(deliveryRatesTable)
      .where(eq(deliveryRatesTable.active, true))
      .orderBy(deliveryRatesTable.regionName);
    res.json(ListDeliveryRatesResponse.parse(rows.map(rateToApi)));
  }),
);

router.get(
  "/quote",
  asyncRoute(async (req, res) => {
    const parsed = GetRequestQuoteQueryParams.safeParse(req.query);
    if (!parsed.success) {
      sendApiError(res, 400, parsed.error.issues[0]?.message ?? "Invalid quote details.");
      return;
    }
    const quote = await getConfiguredQuote(
      parsed.data.transcriptType,
      parsed.data.copyCount,
      parsed.data.deliveryMethod,
      parsed.data.deliveryRegion,
    );
    res.json(GetRequestQuoteResponse.parse(quoteToApi(quote)));
  }),
);

router.get(
  "/dashboard",
  asyncRoute(async (req, res) => {
    const principal = await requirePrincipal(req, res);
    if (!principal) return;

    const scope =
      principal.role === "applicant"
        ? eq(transcriptRequestsTable.applicantClerkUserId, principal.userId)
        : undefined;
    const filters = scope ? [scope] : [];
    const [totalResult] = await db
      .select({ value: count() })
      .from(transcriptRequestsTable)
      .where(scope);
    const [activeResult] = await db
      .select({ value: count() })
      .from(transcriptRequestsTable)
      .where(
        and(
          ...filters,
          notInArray(transcriptRequestsTable.status, [
            "completed",
            "cancelled",
            "refunded",
          ]),
        ),
      );
    const [completedResult] = await db
      .select({ value: count() })
      .from(transcriptRequestsTable)
      .where(and(...filters, eq(transcriptRequestsTable.status, "completed")));
    const [awaitingResult] = await db
      .select({ value: count() })
      .from(transcriptRequestsTable)
      .where(
        and(
          ...filters,
          eq(transcriptRequestsTable.status, "awaiting_payment"),
        ),
      );
    const recentRows = await db
      .select()
      .from(transcriptRequestsTable)
      .where(scope)
      .orderBy(desc(transcriptRequestsTable.createdAt))
      .limit(5);

    res.json(
      GetDashboardSummaryResponse.parse({
        role: principal.role,
        totalRequests: totalResult?.value ?? 0,
        activeRequests: activeResult?.value ?? 0,
        completedRequests: completedResult?.value ?? 0,
        awaitingPayment: awaitingResult?.value ?? 0,
        recentRequests: await requestsToApi(recentRows),
      }),
    );
  }),
);

router.get(
  "/orders",
  asyncRoute(async (req, res) => {
    const principal = await requirePrincipal(req, res);
    if (!principal) return;
    if (principal.role !== "applicant") {
      sendApiError(res, 403, "Applicant access is required to view personal requests.");
      return;
    }

    const rows = await db
      .select()
      .from(transcriptRequestsTable)
      .where(eq(transcriptRequestsTable.applicantClerkUserId, principal.userId))
      .orderBy(desc(transcriptRequestsTable.createdAt));
    res.json(ListMyRequestsResponse.parse(await requestsToApi(rows)));
  }),
);

router.post(
  "/orders",
  asyncRoute(async (req, res) => {
    const principal = await requirePrincipal(req, res, ["applicant"]);
    if (!principal) return;

    const parsed = CreateTranscriptRequestBody.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, parsed.error.issues[0]?.message ?? "Request details are invalid.");
      return;
    }
    const input = parsed.data;
    if (
      input.applicantStatus === "graduate" &&
      input.completionYear !== null &&
      input.completionYear < input.admissionYear
    ) {
      sendApiError(res, 400, "Completion year cannot be before admission year.");
      return;
    }
    if (
      input.transcriptType === "foreign_transcript" &&
      (!input.foreignInstitution?.trim() || !input.foreignCountry?.trim())
    ) {
      sendApiError(res, 400, "Receiving institution and destination country are required.");
      return;
    }
    if (
      input.transcriptType !== "foreign_transcript" &&
      (input.foreignInstitution || input.foreignCountry)
    ) {
      sendApiError(res, 400, "Foreign destination details only apply to foreign transcripts.");
      return;
    }
    if (
      input.deliveryMethod === "courier" &&
      (!input.deliveryRegion ||
        !input.recipientName?.trim() ||
        !input.recipientPhone?.trim() ||
        !input.deliveryCity?.trim() ||
        !input.deliveryAddress?.trim())
    ) {
      sendApiError(res, 400, "Complete the courier recipient and delivery address details.");
      return;
    }

    const quote = await getConfiguredQuote(
      input.transcriptType,
      input.copyCount,
      input.deliveryMethod,
      input.deliveryRegion ?? undefined,
    );
    const paths = [
      input.identityObjectPath,
      ...(input.supportingObjectPath ? [input.supportingObjectPath] : []),
    ];
    const documents = await db
      .select()
      .from(uploadedDocumentsTable)
      .where(
        and(
          eq(uploadedDocumentsTable.ownerClerkUserId, principal.userId),
          inArray(uploadedDocumentsTable.objectPath, paths),
        ),
      );
    const identity = documents.find(
      (document) =>
        document.objectPath === input.identityObjectPath &&
        document.documentType === "identity" &&
        document.requestId === null,
    );
    const supporting = input.supportingObjectPath
      ? documents.find(
          (document) =>
            document.objectPath === input.supportingObjectPath &&
            document.documentType === "supporting_letter" &&
            document.requestId === null,
        )
      : undefined;
    if (!identity || (input.supportingObjectPath && !supporting)) {
      sendApiError(res, 400, "Upload your own identity and supporting files before submitting.");
      return;
    }

    try {
      await Promise.all(
        [identity, ...(supporting ? [supporting] : [])].map(
          verifyUploadedDocument,
        ),
      );
    } catch (error) {
      throw new ApiError(
        400,
        error instanceof Error ? error.message : "One of the uploaded documents is invalid.",
      );
    }

    const id = randomUUID();
    const trackingCode = `TTU-${randomUUID().replaceAll("-", "").slice(0, 10).toUpperCase()}`;
    const created = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(transcriptRequestsTable)
        .values({
          id,
          trackingCode,
          applicantClerkUserId: principal.userId,
          transcriptType: input.transcriptType,
          copyCount: input.copyCount,
          deliveryMethod: input.deliveryMethod,
          deliveryRegion: quote.deliveryRegion,
          studentName: input.studentName.trim(),
          studentIndex: input.studentIndex.trim(),
          studentCategory: input.studentCategory,
          programme: input.programme.trim(),
          department: input.department?.trim() || null,
          applicantStatus: input.applicantStatus,
          admissionYear: input.admissionYear,
          completionYear: input.completionYear,
          phone: input.phone.trim(),
          reason: input.reason.trim(),
          foreignInstitution: input.foreignInstitution?.trim() || null,
          foreignCountry: input.foreignCountry?.trim() || null,
          recipientName: input.recipientName?.trim() || null,
          recipientPhone: input.recipientPhone?.trim() || null,
          deliveryCity: input.deliveryCity?.trim() || null,
          deliveryAddress: input.deliveryAddress?.trim() || null,
          serviceFeePesewas: quote.serviceFeePesewas,
          deliveryFeePesewas: quote.deliveryFeePesewas,
          totalPesewas: quote.totalPesewas,
        })
        .returning();
      if (!row) throw new ApiError(500, "The request could not be saved.");

      const linked = await tx
        .update(uploadedDocumentsTable)
        .set({ requestId: id })
        .where(
          and(
            eq(uploadedDocumentsTable.ownerClerkUserId, principal.userId),
            inArray(uploadedDocumentsTable.objectPath, paths),
            isNull(uploadedDocumentsTable.requestId),
          ),
        )
        .returning({ id: uploadedDocumentsTable.id });
      if (linked.length !== paths.length) {
        throw new ApiError(
          409,
          "One of the uploaded documents has already been attached to another request.",
        );
      }
      await tx.insert(requestStatusHistoryTable).values({
        requestId: id,
        previousStatus: null,
        status: "awaiting_payment",
        actorClerkUserId: principal.userId,
        actorRole: principal.role,
        note: "Request submitted.",
      });
      return row;
    });

    res
      .status(201)
      .json(
        CreateTranscriptRequestResponse.parse(
          requestToApi(created, await getRequestDocuments(created.id)),
        ),
      );
  }),
);

router.get(
  "/orders/:orderId",
  asyncRoute(async (req, res) => {
    const principal = await requirePrincipal(req, res);
    if (!principal) return;
    const parsed = GetTranscriptRequestParams.safeParse(req.params);
    if (!parsed.success) {
      sendApiError(res, 404, "Request not found.");
      return;
    }
    const row = await getVisibleRequest(
      parsed.data.orderId,
      principal.userId,
      principal.role,
    );
    if (!row) {
      sendApiError(res, 404, "Request not found.");
      return;
    }
    res.json(
      GetTranscriptRequestResponse.parse(
        requestToApi(row, await getRequestDocuments(row.id)),
      ),
    );
  }),
);

router.get(
  "/orders/:orderId/timeline",
  asyncRoute(async (req, res) => {
    const principal = await requirePrincipal(req, res);
    if (!principal) return;
    const parsed = GetRequestTimelineParams.safeParse(req.params);
    if (!parsed.success) {
      sendApiError(res, 404, "Request not found.");
      return;
    }
    const row = await getVisibleRequest(
      parsed.data.orderId,
      principal.userId,
      principal.role,
    );
    if (!row) {
      sendApiError(res, 404, "Request not found.");
      return;
    }
    const history = await db
      .select()
      .from(requestStatusHistoryTable)
      .where(eq(requestStatusHistoryTable.requestId, row.id))
      .orderBy(requestStatusHistoryTable.createdAt);
    res.json(
      GetRequestTimelineResponse.parse(
        history.map((event) => ({
          id: event.id,
          previousStatus: event.previousStatus,
          status: event.status,
          actorRole: event.actorRole,
          note: event.note,
          createdAt: event.createdAt,
        })),
      ),
    );
  }),
);

router.post(
  "/orders/:orderId/cancel",
  asyncRoute(async (req, res) => {
    const principal = await requirePrincipal(req, res, ["applicant"]);
    if (!principal) return;
    const parsed = GetTranscriptRequestParams.safeParse(req.params);
    if (!parsed.success) {
      sendApiError(res, 404, "Request not found.");
      return;
    }
    const current = await getVisibleRequest(
      parsed.data.orderId,
      principal.userId,
      principal.role,
    );
    if (!current) {
      sendApiError(res, 404, "Request not found.");
      return;
    }
    if (current.status !== "awaiting_payment") {
      sendApiError(res, 400, "Only an unpaid request can be cancelled by its applicant.");
      return;
    }
    const result = await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(transcriptRequestsTable)
        .set({ status: "cancelled", issueReason: null })
        .where(
          and(
            eq(transcriptRequestsTable.id, current.id),
            eq(transcriptRequestsTable.status, "awaiting_payment"),
          ),
        )
        .returning();
      if (!updated) throw new ApiError(409, "The request status changed. Refresh and try again.");
      await tx.insert(requestStatusHistoryTable).values({
        requestId: current.id,
        previousStatus: current.status,
        status: "cancelled",
        actorClerkUserId: principal.userId,
        actorRole: principal.role,
        note: "Applicant cancelled the unpaid request.",
      });
      return updated;
    });
    res.json(
      CancelTranscriptRequestResponse.parse(
        requestToApi(result, await getRequestDocuments(result.id)),
      ),
    );
  }),
);

router.post(
  "/orders/:orderId/checkout",
  asyncRoute(async (req, res) => {
    const principal = await requirePrincipal(req, res, ["applicant"]);
    if (!principal) return;
    const parsed = GetTranscriptRequestParams.safeParse(req.params);
    if (!parsed.success) {
      sendApiError(res, 404, "Request not found.");
      return;
    }
    const row = await getVisibleRequest(
      parsed.data.orderId,
      principal.userId,
      principal.role,
    );
    if (!row) {
      sendApiError(res, 404, "Request not found.");
      return;
    }
    if (row.status !== "awaiting_payment") {
      sendApiError(res, 409, "Only an unpaid request can be checked out.");
      return;
    }
    sendApiError(
      res,
      503,
      "Online payment is unavailable until a payment provider is connected.",
    );
  }),
);

router.get(
  "/host/queue",
  asyncRoute(async (req, res) => {
    const principal = await requirePrincipal(req, res, STAFF_ROLES);
    if (!principal) return;
    const parsed = ListHostQueueQueryParams.safeParse(req.query);
    if (!parsed.success) {
      sendApiError(res, 400, parsed.error.issues[0]?.message ?? "Invalid queue filters.");
      return;
    }
    const conditions = [
      notInArray(transcriptRequestsTable.status, [
        "awaiting_payment",
        "cancelled",
        "refunded",
      ]),
    ];
    if (parsed.data.status) {
      conditions.push(eq(transcriptRequestsTable.status, parsed.data.status));
    }
    if (parsed.data.search) {
      const search = `%${parsed.data.search.replaceAll("%", "\\%").replaceAll("_", "\\_")}%`;
      const match = or(
        ilike(transcriptRequestsTable.studentName, search),
        ilike(transcriptRequestsTable.studentIndex, search),
        ilike(transcriptRequestsTable.trackingCode, search),
      );
      if (match) conditions.push(match);
    }
    const rows = await db
      .select()
      .from(transcriptRequestsTable)
      .where(and(...conditions))
      .orderBy(desc(transcriptRequestsTable.createdAt))
      .limit(200);
    res.json(ListHostQueueResponse.parse(await requestsToApi(rows)));
  }),
);

router.post(
  "/host/orders/:orderId/status",
  asyncRoute(async (req, res) => {
    const principal = await requirePrincipal(req, res, STAFF_ROLES);
    if (!principal) return;
    const params = UpdateRequestStatusParams.safeParse(req.params);
    if (!params.success) {
      sendApiError(res, 404, "Request not found.");
      return;
    }
    const body = UpdateRequestStatusBody.safeParse(req.body);
    if (!body.success) {
      sendApiError(res, 400, body.error.issues[0]?.message ?? "Invalid status update.");
      return;
    }

    const current = await getVisibleRequest(
      params.data.orderId,
      principal.userId,
      principal.role,
    );
    if (!current) {
      sendApiError(res, 404, "Request not found.");
      return;
    }
    const target = body.data.status;
    const note = body.data.note?.trim() || null;

    if (target === "paid" || target === "refunded" || target === "awaiting_payment") {
      sendApiError(res, 400, "Payment statuses can only be changed by verified payment events.");
      return;
    }
    if (target === "issue" && !note) {
      sendApiError(res, 400, "Add a note explaining what needs attention.");
      return;
    }
    if (target === "cancelled" && !(principal.role === "admin" && current.status === "issue")) {
      sendApiError(res, 403, "Only an administrator can cancel a request that has an unresolved issue.");
      return;
    }

    let allowed =
      (current.status === "paid" && target === "verifying") ||
      (current.status === "verifying" && ["processing", "issue"].includes(target)) ||
      (current.status === "processing" && ["collected", "issue"].includes(target)) ||
      (current.status === "collected" &&
        (target === "issue" ||
          (target === "dispatched" && current.deliveryMethod === "courier") ||
          (target === "completed" && current.deliveryMethod === "digital"))) ||
      (current.status === "dispatched" && ["completed", "issue"].includes(target));

    if (current.status === "issue" && target === "cancelled" && principal.role === "admin") {
      allowed = true;
    }
    if (current.status === "issue" && target !== "cancelled") {
      const [previous] = await db
        .select({ status: requestStatusHistoryTable.status })
        .from(requestStatusHistoryTable)
        .where(
          and(
            eq(requestStatusHistoryTable.requestId, current.id),
            ne(requestStatusHistoryTable.status, "issue"),
            ne(requestStatusHistoryTable.status, "cancelled"),
            ne(requestStatusHistoryTable.status, "refunded"),
          ),
        )
        .orderBy(desc(requestStatusHistoryTable.createdAt))
        .limit(1);
      allowed = previous?.status === target;
    }
    if (!allowed) {
      sendApiError(res, 400, `The request cannot move from ${current.status} to ${target}.`);
      return;
    }

    let transcriptDocument:
      | (typeof uploadedDocumentsTable.$inferSelect)
      | undefined;
    if (body.data.transcriptObjectPath) {
      const [document] = await db
        .select()
        .from(uploadedDocumentsTable)
        .where(
          and(
            eq(uploadedDocumentsTable.objectPath, body.data.transcriptObjectPath),
            eq(uploadedDocumentsTable.ownerClerkUserId, principal.userId),
            eq(uploadedDocumentsTable.documentType, "transcript_scan"),
          ),
        )
        .limit(1);
      if (!document || (document.requestId && document.requestId !== current.id)) {
        sendApiError(res, 400, "Upload a transcript file belonging to this staff account.");
        return;
      }
      try {
        await verifyUploadedDocument(document);
      } catch (error) {
        throw new ApiError(
          400,
          error instanceof Error ? error.message : "The transcript file is invalid.",
        );
      }
      transcriptDocument = document;
    }

    const courierName = body.data.courierName?.trim() || current.courierName;
    const courierTrackingNumber =
      body.data.courierTrackingNumber?.trim() || current.courierTrackingNumber;
    if (
      target === "dispatched" &&
      current.deliveryMethod === "courier" &&
      (!courierName || !courierTrackingNumber)
    ) {
      sendApiError(res, 400, "Courier name and tracking number are required before dispatch.");
      return;
    }
    const transcriptObjectPath =
      body.data.transcriptObjectPath || current.transcriptObjectPath;
    if (
      target === "completed" &&
      current.deliveryMethod === "digital" &&
      !transcriptObjectPath
    ) {
      sendApiError(res, 400, "Upload the completed transcript before marking digital delivery complete.");
      return;
    }

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(transcriptRequestsTable)
        .set({
          status: target,
          courierName,
          courierTrackingNumber,
          transcriptObjectPath,
          issueReason: target === "issue" ? note : null,
        })
        .where(
          and(
            eq(transcriptRequestsTable.id, current.id),
            eq(transcriptRequestsTable.status, current.status),
          ),
        )
        .returning();
      if (!row) throw new ApiError(409, "The request status changed. Refresh and try again.");

      if (transcriptDocument) {
        await tx
          .update(uploadedDocumentsTable)
          .set({ requestId: current.id })
          .where(eq(uploadedDocumentsTable.id, transcriptDocument.id));
      }
      await tx.insert(requestStatusHistoryTable).values({
        requestId: current.id,
        previousStatus: current.status,
        status: target,
        actorClerkUserId: principal.userId,
        actorRole: principal.role,
        note,
      });
      return row;
    });
    res.json(
      UpdateRequestStatusResponse.parse(
        requestToApi(updated, await getRequestDocuments(updated.id)),
      ),
    );
  }),
);

router.get(
  "/admin/pricing",
  asyncRoute(async (req, res) => {
    const principal = await requirePrincipal(req, res, ["admin"]);
    if (!principal) return;
    await ensureServiceCatalog();
    const [services, rates] = await Promise.all([
      db.select().from(transcriptServicesTable).orderBy(transcriptServicesTable.type),
      db.select().from(deliveryRatesTable).orderBy(deliveryRatesTable.regionName),
    ]);
    res.json(
      GetAdminPricingResponse.parse({
        services: services.map(serviceToApi),
        deliveryRates: rates.map(rateToApi),
      }),
    );
  }),
);

router.patch(
  "/admin/pricing/services/:transcriptType",
  asyncRoute(async (req, res) => {
    const principal = await requirePrincipal(req, res, ["admin"]);
    if (!principal) return;
    const params = UpdateServicePricingParams.safeParse(req.params);
    if (!params.success) {
      sendApiError(res, 400, "Unknown transcript service.");
      return;
    }
    const body = UpdateServicePricingBody.safeParse(req.body);
    if (!body.success) {
      sendApiError(res, 400, body.error.issues[0]?.message ?? "Invalid price settings.");
      return;
    }
    if (body.data.expectedDaysMin > body.data.expectedDaysMax) {
      sendApiError(res, 400, "Minimum turnaround cannot be longer than maximum turnaround.");
      return;
    }
    const service = await ensureServiceCatalog().then(() =>
      db
        .update(transcriptServicesTable)
        .set({
          unitPricePesewas: ghsToPesewas(body.data.priceGhs),
          expectedDaysMin: body.data.expectedDaysMin,
          expectedDaysMax: body.data.expectedDaysMax,
          active: body.data.active,
        })
        .where(
          eq(transcriptServicesTable.type, params.data.transcriptType),
        )
        .returning(),
    );
    if (!service[0]) {
      sendApiError(res, 404, "Transcript service not found.");
      return;
    }
    res.json(UpdateServicePricingResponse.parse(serviceToApi(service[0])));
  }),
);

router.post(
  "/admin/pricing/delivery-rates",
  asyncRoute(async (req, res) => {
    const principal = await requirePrincipal(req, res, ["admin"]);
    if (!principal) return;
    const body = CreateDeliveryRateBody.safeParse(req.body);
    if (!body.success) {
      sendApiError(res, 400, body.error.issues[0]?.message ?? "Invalid delivery region.");
      return;
    }
    if (body.data.expectedDaysMin > body.data.expectedDaysMax) {
      sendApiError(res, 400, "Minimum turnaround cannot be longer than maximum turnaround.");
      return;
    }
    const regionKey = body.data.regionKey.trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9_-]{1,79}$/.test(regionKey)) {
      sendApiError(res, 400, "Use a region key with letters, numbers, hyphens or underscores.");
      return;
    }
    try {
      const [rate] = await db
        .insert(deliveryRatesTable)
        .values({
          regionKey,
          regionName: body.data.regionName.trim(),
          feePesewas: ghsToPesewas(body.data.feeGhs),
          expectedDaysMin: body.data.expectedDaysMin,
          expectedDaysMax: body.data.expectedDaysMax,
          active: body.data.active,
        })
        .returning();
      res.status(201).json(CreateDeliveryRateResponse.parse(rateToApi(rate!)));
    } catch (error) {
      if ((error as { code?: string }).code === "23505") {
        sendApiError(res, 409, "A courier region with this key already exists.");
        return;
      }
      throw error;
    }
  }),
);

router.patch(
  "/admin/pricing/delivery-rates/:regionKey",
  asyncRoute(async (req, res) => {
    const principal = await requirePrincipal(req, res, ["admin"]);
    if (!principal) return;
    const params = UpdateDeliveryRateParams.safeParse(req.params);
    if (!params.success) {
      sendApiError(res, 400, "Invalid delivery region.");
      return;
    }
    const body = UpdateDeliveryRateBody.safeParse(req.body);
    if (!body.success) {
      sendApiError(res, 400, body.error.issues[0]?.message ?? "Invalid delivery fee settings.");
      return;
    }
    if (body.data.expectedDaysMin > body.data.expectedDaysMax) {
      sendApiError(res, 400, "Minimum turnaround cannot be longer than maximum turnaround.");
      return;
    }
    const [rate] = await db
      .update(deliveryRatesTable)
      .set({
        regionName: body.data.regionName.trim(),
        feePesewas: ghsToPesewas(body.data.feeGhs),
        expectedDaysMin: body.data.expectedDaysMin,
        expectedDaysMax: body.data.expectedDaysMax,
        active: body.data.active,
      })
      .where(eq(deliveryRatesTable.regionKey, params.data.regionKey))
      .returning();
    if (!rate) {
      sendApiError(res, 404, "Delivery region not found.");
      return;
    }
    res.json(UpdateDeliveryRateResponse.parse(rateToApi(rate)));
  }),
);

router.get(
  "/admin/accounts",
  asyncRoute(async (req, res) => {
    const principal = await requirePrincipal(req, res, ["admin"]);
    if (!principal) return;
    const accounts = await db
      .select()
      .from(userRolesTable)
      .where(inArray(userRolesTable.role, STAFF_ROLES))
      .orderBy(userRolesTable.role, userRolesTable.email);
    res.json(
      ListStaffAccountsResponse.parse(accounts.map(staffAccountToApi)),
    );
  }),
);

router.post(
  "/admin/accounts",
  asyncRoute(async (req, res) => {
    const principal = await requirePrincipal(req, res, ["admin"]);
    if (!principal) return;
    const body = AssignStaffRoleBody.safeParse(req.body);
    if (!body.success) {
      sendApiError(res, 400, body.error.issues[0]?.message ?? "Invalid account details.");
      return;
    }
    const user = await findClerkUserByEmail(body.data.email);
    if (!user) {
      sendApiError(res, 404, "No signed-up account uses that email address.");
      return;
    }
    const email =
      user.emailAddresses.find(
        (address) => address.id === user.primaryEmailAddressId,
      )?.emailAddress ?? body.data.email.trim().toLowerCase();
    try {
      const account = await setAccountRole(
        user.id,
        email,
        body.data.role,
        principal.userId,
        true,
      );
      res.json(
        AssignStaffRoleResponse.parse({
          clerkUserId: account.clerkUserId,
          email: account?.email ?? email,
          role: account?.role ?? body.data.role,
        }),
      );
    } catch (error) {
      if ((error as { code?: string }).code === "23505") {
        sendApiError(res, 409, "Only one account can hold the authorized host role.");
        return;
      }
      throw error;
    }
  }),
);

router.patch(
  "/admin/accounts/:clerkUserId",
  asyncRoute(async (req, res) => {
    const principal = await requirePrincipal(req, res, ["admin"]);
    if (!principal) return;
    const params = UpdateStaffRoleParams.safeParse(req.params);
    if (!params.success) {
      sendApiError(res, 400, "Invalid staff account.");
      return;
    }
    const body = UpdateStaffRoleBody.safeParse(req.body);
    if (!body.success) {
      sendApiError(res, 400, body.error.issues[0]?.message ?? "Invalid access role.");
      return;
    }
    try {
      const account = await setAccountRole(
        params.data.clerkUserId,
        null,
        body.data.role,
        principal.userId,
      );
      res.json(UpdateStaffRoleResponse.parse(staffAccountToApi(account)));
    } catch (error) {
      if ((error as { code?: string }).code === "23505") {
        sendApiError(res, 409, "Only one account can hold the authorized host role.");
        return;
      }
      throw error;
    }
  }),
);

export default router;
