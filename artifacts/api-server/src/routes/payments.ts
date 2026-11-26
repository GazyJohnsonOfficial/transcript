import { randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { Router, type IRouter, type Request } from "express";
import {
  db,
  lockRowsForUpdate,
  requestStatusHistoryTable,
  transcriptPaymentsTable,
  transcriptRequestsTable,
} from "@workspace/db";
import { clerkClient } from "@clerk/express";
import {
  initializePaystackTransaction,
  requestPaystackRefund,
  verifyPaystackTransaction,
  verifyPaystackWebhookSignature,
} from "../lib/paystack";
import { ApiError, asyncRoute } from "../lib/routeHelpers";
import { requirePrincipal, sendApiError } from "../lib/authorization";
import { isExpiredPendingPayment } from "../lib/paymentPolicy";
import { rateLimit } from "../lib/rateLimit";
import { logger } from "../lib/logger";

const router: IRouter = Router();
const checkoutLimiter = rateLimit({ windowMs: 60 * 60_000, max: 60 });
const paymentActionLimiter = rateLimit({ windowMs: 60 * 60_000, max: 30 });

function orderIdFrom(req: Request) {
  const value = req.params.orderId;
  return Array.isArray(value) ? value[0] : value;
}

async function getPaymentByReference(reference: string) {
  const [payment] = await db
    .select()
    .from(transcriptPaymentsTable)
    .where(
      and(
        eq(transcriptPaymentsTable.provider, "paystack"),
        eq(transcriptPaymentsTable.providerReference, reference),
      ),
    )
    .limit(1);
  return payment;
}

async function confirmPayment(reference: string) {
  const payment = await getPaymentByReference(reference);
  if (!payment) throw new ApiError(404, "Payment reference not found.");

  const verified = await verifyPaystackTransaction(reference);
  if (
    verified.reference !== reference ||
    verified.status !== "success" ||
    verified.currency !== payment.currency ||
    verified.amount !== payment.amountPesewas
  ) {
    throw new ApiError(
      409,
      "Paystack has not confirmed a successful payment matching this request.",
    );
  }

  return db.transaction(async (tx) => {
    const [lockedPayment] = await lockRowsForUpdate(
      tx
        .select()
        .from(transcriptPaymentsTable)
        .where(eq(transcriptPaymentsTable.id, payment.id))
        .limit(1),
    );
    if (!lockedPayment) throw new ApiError(404, "Payment reference not found.");

    const [request] = await lockRowsForUpdate(
      tx
        .select()
        .from(transcriptRequestsTable)
        .where(eq(transcriptRequestsTable.id, lockedPayment.requestId))
        .limit(1),
    );
    if (!request) throw new ApiError(404, "Transcript request not found.");

    if (
      lockedPayment.status === "refund_pending" ||
      lockedPayment.status === "refunded"
    ) {
      throw new ApiError(
        409,
        "This payment is already being refunded or refunded.",
      );
    }

    const [updatedPayment] = await tx
      .update(transcriptPaymentsTable)
      .set({
        status: "succeeded",
        providerTransactionId: String(verified.id),
      })
      .where(eq(transcriptPaymentsTable.id, lockedPayment.id))
      .returning();

    if (request.status === "awaiting_payment") {
      await tx
        .update(transcriptRequestsTable)
        .set({ status: "paid" })
        .where(eq(transcriptRequestsTable.id, request.id));
      await tx.insert(requestStatusHistoryTable).values({
        requestId: request.id,
        previousStatus: "awaiting_payment",
        status: "paid",
        actorClerkUserId: "paystack",
        actorRole: "applicant",
        note: "Payment confirmed by Paystack.",
      });
      return {
        paymentStatus: updatedPayment!.status,
        requestStatus: "paid" as const,
        needsAttention: false,
      };
    }

    if (request.status !== "paid") {
      logger.error(
        { reference, requestId: request.id, requestStatus: request.status },
        "Paystack confirmed payment for a request that cannot be marked paid",
      );
      return {
        paymentStatus: updatedPayment!.status,
        requestStatus: request.status,
        needsAttention: true,
      };
    }

    return {
      paymentStatus: updatedPayment!.status,
      requestStatus: request.status,
      needsAttention: false,
    };
  });
}

async function completeRefund(reference: string) {
  const payment = await getPaymentByReference(reference);
  if (!payment) {
    logger.error(
      { reference },
      "Paystack refund event has no matching payment",
    );
    return;
  }

  await db.transaction(async (tx) => {
    const [lockedPayment] = await lockRowsForUpdate(
      tx
        .select()
        .from(transcriptPaymentsTable)
        .where(eq(transcriptPaymentsTable.id, payment.id))
        .limit(1),
    );
    if (!lockedPayment || lockedPayment.status === "refunded") return;
    if (lockedPayment.status !== "refund_pending") {
      logger.error(
        { reference, paymentStatus: lockedPayment.status },
        "Paystack confirmed a refund that was not initiated by this system",
      );
      return;
    }

    const [request] = await lockRowsForUpdate(
      tx
        .select()
        .from(transcriptRequestsTable)
        .where(eq(transcriptRequestsTable.id, lockedPayment.requestId))
        .limit(1),
    );
    if (!request) throw new ApiError(404, "Transcript request not found.");

    await tx
      .update(transcriptPaymentsTable)
      .set({ status: "refunded" })
      .where(eq(transcriptPaymentsTable.id, lockedPayment.id));
    if (request.status === "cancelled" || request.status === "issue") {
      await tx
        .update(transcriptRequestsTable)
        .set({ status: "refunded", issueReason: null })
        .where(eq(transcriptRequestsTable.id, request.id));
      await tx.insert(requestStatusHistoryTable).values({
        requestId: request.id,
        previousStatus: request.status,
        status: "refunded",
        actorClerkUserId: "paystack",
        actorRole: "admin",
        note: "Refund processed by Paystack.",
      });
    } else {
      logger.error(
        { reference, requestId: request.id, requestStatus: request.status },
        "Paystack refund processed for a request in an unexpected status",
      );
    }
  });
}

async function failRefund(reference: string) {
  const payment = await getPaymentByReference(reference);
  if (!payment) return;
  await db
    .update(transcriptPaymentsTable)
    .set({ status: "succeeded" })
    .where(
      and(
        eq(transcriptPaymentsTable.id, payment.id),
        eq(transcriptPaymentsTable.status, "refund_pending"),
      ),
    );
}

async function failPayment(reference: string) {
  const payment = await getPaymentByReference(reference);
  if (!payment) return;
  await db
    .update(transcriptPaymentsTable)
    .set({ status: "failed" })
    .where(
      and(
        eq(transcriptPaymentsTable.id, payment.id),
        eq(transcriptPaymentsTable.status, "pending"),
      ),
    );
}

router.post(
  "/orders/:orderId/checkout",
  checkoutLimiter,
  asyncRoute(async (req, res) => {
    const principal = await requirePrincipal(req, res, ["applicant"]);
    if (!principal) return;

    const id = orderIdFrom(req);
    if (!/^[\da-f-]{36}$/i.test(id)) {
      sendApiError(res, 404, "Request not found.");
      return;
    }

    const checkout = await db.transaction(async (tx) => {
      const [request] = await lockRowsForUpdate(
        tx
          .select()
          .from(transcriptRequestsTable)
          .where(
            and(
              eq(transcriptRequestsTable.id, id),
              eq(
                transcriptRequestsTable.applicantClerkUserId,
                principal.userId,
              ),
            ),
          )
          .limit(1),
      );
      if (!request) throw new ApiError(404, "Request not found.");
      if (request.status !== "awaiting_payment") {
        throw new ApiError(409, "Only an unpaid request can be checked out.");
      }

      const [existingPayment] = await lockRowsForUpdate(
        tx
          .select()
          .from(transcriptPaymentsTable)
          .where(
            and(
              eq(transcriptPaymentsTable.requestId, request.id),
              eq(transcriptPaymentsTable.provider, "paystack"),
              eq(transcriptPaymentsTable.status, "pending"),
            ),
          )
          .orderBy(desc(transcriptPaymentsTable.createdAt))
          .limit(1),
      );

      let reusablePayment: typeof existingPayment | undefined = existingPayment;
      if (reusablePayment && isExpiredPendingPayment(reusablePayment.createdAt)) {
        await tx
          .update(transcriptPaymentsTable)
          .set({ status: "failed" })
          .where(eq(transcriptPaymentsTable.id, reusablePayment.id));
        reusablePayment = undefined;
      }

      if (reusablePayment?.authorizationUrl) {
        return {
          payment: reusablePayment,
          authorizationUrl: reusablePayment.authorizationUrl,
        };
      }

      if (reusablePayment)
        return { payment: reusablePayment, authorizationUrl: null };

      const [createdPayment] = await tx
        .insert(transcriptPaymentsTable)
        .values({
          requestId: request.id,
          provider: "paystack",
          providerReference: `TTU-${randomUUID()}`,
          amountPesewas: request.totalPesewas,
          currency: request.currency,
        })
        .returning();
      return { payment: createdPayment!, authorizationUrl: null };
    });

    if (checkout.authorizationUrl) {
      res.json({
        checkoutUrl: checkout.authorizationUrl,
        reference: checkout.payment.providerReference,
      });
      return;
    }

    const clerkUser = await clerkClient.users.getUser(principal.userId);
    const email = clerkUser.emailAddresses.find(
      (address) => address.id === clerkUser.primaryEmailAddressId,
    )?.emailAddress;
    if (!email)
      throw new ApiError(
        400,
        "Add a verified email to your account before paying.",
      );

    const frontendUrl =
      process.env.FRONTEND_URL?.trim() || process.env.LOCAL_APP_ORIGIN?.trim();
    if (!frontendUrl) {
      throw new ApiError(
        503,
        "FRONTEND_URL must be configured for Paystack checkout.",
      );
    }
    let callbackUrl: URL;
    try {
      callbackUrl = new URL(`/app/requests/${id}`, frontendUrl);
    } catch {
      throw new ApiError(503, "FRONTEND_URL must be a valid absolute URL.");
    }

    const initialized = await initializePaystackTransaction({
      email,
      amountPesewas: checkout.payment.amountPesewas,
      reference: checkout.payment.providerReference,
      callbackUrl: callbackUrl.toString(),
    });
    await db
      .update(transcriptPaymentsTable)
      .set({ authorizationUrl: initialized.authorizationUrl })
      .where(eq(transcriptPaymentsTable.id, checkout.payment.id));

    res.json({
      checkoutUrl: initialized.authorizationUrl,
      reference: checkout.payment.providerReference,
    });
  }),
);

router.get(
  "/payments/verify",
  checkoutLimiter,
  asyncRoute(async (req, res) => {
    const principal = await requirePrincipal(req, res, ["applicant"]);
    if (!principal) return;
    const reference =
      typeof req.query.reference === "string" ? req.query.reference.trim() : "";
    if (!/^TTU-[\da-f-]{36}$/i.test(reference)) {
      sendApiError(res, 400, "A valid Paystack reference is required.");
      return;
    }

    const payment = await getPaymentByReference(reference);
    if (!payment) {
      sendApiError(res, 404, "Payment reference not found.");
      return;
    }
    const [request] = await db
      .select()
      .from(transcriptRequestsTable)
      .where(
        and(
          eq(transcriptRequestsTable.id, payment.requestId),
          eq(transcriptRequestsTable.applicantClerkUserId, principal.userId),
        ),
      )
      .limit(1);
    if (!request) {
      sendApiError(res, 404, "Payment reference not found.");
      return;
    }

    const result = await confirmPayment(reference);
    res.json({
      reference,
      paymentStatus: result.paymentStatus,
      requestStatus: result.requestStatus,
      needsAttention: result.needsAttention,
    });
  }),
);

router.post(
  "/payments/webhook",
  asyncRoute(async (req, res) => {
    if (!Buffer.isBuffer(req.body)) {
      sendApiError(res, 400, "Paystack webhook body must be JSON.");
      return;
    }
    const signature = req.get("x-paystack-signature") ?? undefined;
    let validSignature = false;
    try {
      validSignature = verifyPaystackWebhookSignature(req.body, signature);
    } catch (error) {
      if (error instanceof ApiError && error.status === 503) {
        sendApiError(res, error.status, error.message);
        return;
      }
      throw error;
    }
    if (!validSignature) {
      sendApiError(res, 401, "Invalid Paystack webhook signature.");
      return;
    }

    let event: {
      event?: string;
      data?: {
        reference?: string;
        transaction?: { reference?: string };
      };
    };
    try {
      event = JSON.parse(req.body.toString("utf8")) as typeof event;
    } catch {
      sendApiError(res, 400, "Paystack webhook body is not valid JSON.");
      return;
    }

    const reference =
      event.data?.reference ?? event.data?.transaction?.reference;
    if (event.event === "charge.success" && reference) {
      try {
        await confirmPayment(reference);
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          logger.error(
            { reference },
            "Paystack success event has no matching payment",
          );
          res.status(200).json({ received: true });
          return;
        }
        throw error;
      }
    } else if (event.event === "charge.failed" && reference) {
      await failPayment(reference);
    } else if (event.event === "refund.processed" && reference) {
      await completeRefund(reference);
    } else if (event.event === "refund.failed" && reference) {
      await failRefund(reference);
    }

    res.status(200).json({ received: true });
  }),
);

router.post(
  "/admin/orders/:orderId/cancel",
  paymentActionLimiter,
  asyncRoute(async (req, res) => {
    const principal = await requirePrincipal(req, res, ["admin"]);
    if (!principal) return;
    const id = orderIdFrom(req);
    if (!/^[\da-f-]{36}$/i.test(id)) {
      sendApiError(res, 404, "Request not found.");
      return;
    }

    const updated = await db.transaction(async (tx) => {
      const [request] = await lockRowsForUpdate(
        tx
          .select()
          .from(transcriptRequestsTable)
          .where(eq(transcriptRequestsTable.id, id))
          .limit(1),
      );
      if (!request) throw new ApiError(404, "Request not found.");
      if (request.status === "awaiting_payment") {
        const pendingPayments = await lockRowsForUpdate(
          tx
            .select()
            .from(transcriptPaymentsTable)
            .where(
              and(
                eq(transcriptPaymentsTable.requestId, request.id),
                eq(transcriptPaymentsTable.status, "pending"),
              ),
            ),
        );
        if (
          pendingPayments.some(
            (payment) => !isExpiredPendingPayment(payment.createdAt),
          )
        ) {
          throw new ApiError(
            409,
            "Checkout is still in progress. Wait for payment confirmation or expiry before cancelling.",
          );
        }
        for (const payment of pendingPayments) {
          await tx
            .update(transcriptPaymentsTable)
            .set({ status: "failed" })
            .where(eq(transcriptPaymentsTable.id, payment.id));
        }
      } else if (
        ![
          "paid",
          "verifying",
          "processing",
          "collected",
          "dispatched",
          "issue",
        ].includes(request.status)
      ) {
        throw new ApiError(
          409,
          "Only a paid or unpaid-expired request can be cancelled.",
        );
      }
      const [row] = await tx
        .update(transcriptRequestsTable)
        .set({ status: "cancelled", issueReason: null })
        .where(eq(transcriptRequestsTable.id, request.id))
        .returning();
      await tx.insert(requestStatusHistoryTable).values({
        requestId: request.id,
        previousStatus: request.status,
        status: "cancelled",
        actorClerkUserId: principal.userId,
        actorRole: "admin",
        note: "Request cancelled by an administrator.",
      });
      return row!;
    });
    res.json({ status: "cancelled", requestStatus: updated.status });
  }),
);

router.post(
  "/orders/:orderId/refund",
  paymentActionLimiter,
  asyncRoute(async (req, res) => {
    const principal = await requirePrincipal(req, res, ["admin"]);
    if (!principal) return;
    const id = orderIdFrom(req);
    if (!/^[\da-f-]{36}$/i.test(id)) {
      sendApiError(res, 404, "Request not found.");
      return;
    }

    const reservedRefund = await db.transaction(async (tx) => {
      const [request] = await lockRowsForUpdate(
        tx
          .select()
          .from(transcriptRequestsTable)
          .where(eq(transcriptRequestsTable.id, id))
          .limit(1),
      );
      if (!request) throw new ApiError(404, "Request not found.");
      if (request.status !== "cancelled" && request.status !== "issue") {
        throw new ApiError(
          409,
          "Only a cancelled or flagged request can be refunded.",
        );
      }
      const [pendingRefund] = await lockRowsForUpdate(
        tx
          .select()
          .from(transcriptPaymentsTable)
          .where(
            and(
              eq(transcriptPaymentsTable.requestId, request.id),
              eq(transcriptPaymentsTable.provider, "paystack"),
              eq(transcriptPaymentsTable.status, "refund_pending"),
            ),
          )
          .limit(1),
      );
      if (pendingRefund) {
        return {
          payment: pendingRefund,
          requestStatus: request.status,
          alreadyPending: true,
        };
      }
      const [paidPayment] = await lockRowsForUpdate(
        tx
          .select()
          .from(transcriptPaymentsTable)
          .where(
            and(
              eq(transcriptPaymentsTable.requestId, request.id),
              eq(transcriptPaymentsTable.provider, "paystack"),
              eq(transcriptPaymentsTable.status, "succeeded"),
            ),
          )
          .orderBy(desc(transcriptPaymentsTable.createdAt))
          .limit(1),
      );
      if (!paidPayment?.providerTransactionId) {
        throw new ApiError(
          409,
          "No confirmed Paystack payment is available to refund.",
        );
      }
      const [reserved] = await tx
        .update(transcriptPaymentsTable)
        .set({ status: "refund_pending" })
        .where(eq(transcriptPaymentsTable.id, paidPayment.id))
        .returning();
      return {
        payment: reserved!,
        requestStatus: request.status,
        alreadyPending: false,
      };
    });

    if (reservedRefund.alreadyPending) {
      res.status(202).json({
        status: "refund_pending",
        requestStatus: reservedRefund.requestStatus,
      });
      return;
    }

    const transactionId = Number(reservedRefund.payment.providerTransactionId);
    if (!Number.isSafeInteger(transactionId) || transactionId <= 0) {
      throw new ApiError(
        409,
        "The Paystack transaction identifier is invalid.",
      );
    }
    let refund;
    try {
      refund = await requestPaystackRefund(transactionId);
    } catch (error) {
      const ambiguous =
        error instanceof ApiError &&
        (error.code === "paystack_unreachable" ||
          error.code === "paystack_invalid_response");
      if (ambiguous) {
        logger.error(
          {
            paymentId: reservedRefund.payment.id,
            transactionId,
          },
          "Paystack refund outcome is unknown; keeping payment in refund_pending for reconciliation",
        );
        res.status(202).json({
          status: "refund_pending",
          requestStatus: reservedRefund.requestStatus,
        });
        return;
      }
      await db
        .update(transcriptPaymentsTable)
        .set({ status: "succeeded" })
        .where(
          and(
            eq(transcriptPaymentsTable.id, reservedRefund.payment.id),
            eq(transcriptPaymentsTable.status, "refund_pending"),
          ),
        );
      throw error;
    }
    if (refund.status === "processed") {
      await completeRefund(reservedRefund.payment.providerReference);
      res.status(200).json({ status: "refunded", requestStatus: "refunded" });
      return;
    }

    res.status(202).json({
      status: "refund_pending",
      requestStatus: reservedRefund.requestStatus,
    });
  }),
);

export default router;
