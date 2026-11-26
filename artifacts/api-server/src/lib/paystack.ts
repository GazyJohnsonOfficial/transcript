import { createHmac, timingSafeEqual } from "node:crypto";
import { ApiError } from "./routeHelpers";

const PAYSTACK_API = "https://api.paystack.co";

type PaystackEnvelope<T> = {
  status: boolean;
  message?: string;
  data: T;
};

export type PaystackTransaction = {
  id: number;
  reference: string;
  status: string;
  amount: number;
  currency: string;
};

export type PaystackRefund = {
  status: string;
  transaction?: { reference?: string };
  reference?: string;
};

function getSecretKey(): string {
  const secretKey = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (!secretKey || !/^sk_(test|live)_/.test(secretKey)) {
    throw new ApiError(
      503,
      "Set PAYSTACK_SECRET_KEY to a valid Paystack secret key on this server.",
    );
  }
  if (
    process.env.NODE_ENV !== "production" &&
    !secretKey.startsWith("sk_test_")
  ) {
    throw new ApiError(
      503,
      "Local development must use a Paystack test secret key.",
    );
  }
  return secretKey;
}

async function paystackRequest<T>(
  endpoint: string,
  init: RequestInit,
): Promise<T> {
  const secretKey = getSecretKey();
  let response: Response;
  try {
    response = await fetch(`${PAYSTACK_API}${endpoint}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
        ...init.headers,
      },
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    throw new ApiError(
      502,
      error instanceof Error
        ? `Could not reach Paystack: ${error.message}`
        : "Could not reach Paystack.",
      "paystack_unreachable",
    );
  }

  let result: PaystackEnvelope<T>;
  try {
    result = (await response.json()) as PaystackEnvelope<T>;
  } catch {
    throw new ApiError(
      502,
      "Paystack returned an invalid response.",
      "paystack_invalid_response",
    );
  }
  if (!response.ok || result.status !== true) {
    throw new ApiError(
      502,
      result.message || "Paystack could not complete the payment operation.",
      "paystack_rejected",
    );
  }
  return result.data;
}

export async function initializePaystackTransaction(input: {
  email: string;
  amountPesewas: number;
  reference: string;
  callbackUrl: string;
}): Promise<{ authorizationUrl: string }> {
  const result = await paystackRequest<{
    authorization_url: string;
    reference: string;
  }>("/transaction/initialize", {
    method: "POST",
    body: JSON.stringify({
      email: input.email,
      amount: input.amountPesewas,
      currency: "GHS",
      reference: input.reference,
      callback_url: input.callbackUrl,
    }),
  });
  const checkoutUrl = new URL(result.authorization_url);
  if (
    checkoutUrl.protocol !== "https:" ||
    checkoutUrl.hostname !== "checkout.paystack.com"
  ) {
    throw new ApiError(502, "Paystack returned an unexpected checkout URL.");
  }
  if (result.reference !== input.reference) {
    throw new ApiError(502, "Paystack returned a mismatched transaction reference.");
  }
  return { authorizationUrl: checkoutUrl.toString() };
}

export function verifyPaystackWebhookSignature(
  rawBody: Buffer,
  signature: string | undefined,
): boolean {
  if (!signature || !/^[a-f\d]{128}$/i.test(signature)) return false;
  const expected = createHmac("sha512", getSecretKey())
    .update(rawBody)
    .digest();
  const received = Buffer.from(signature, "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
}

export async function verifyPaystackTransaction(
  reference: string,
): Promise<PaystackTransaction> {
  return paystackRequest<PaystackTransaction>(
    `/transaction/verify/${encodeURIComponent(reference)}`,
    { method: "GET" },
  );
}

export async function requestPaystackRefund(
  transactionId: number,
): Promise<PaystackRefund> {
  return paystackRequest<PaystackRefund>("/refund", {
    method: "POST",
    body: JSON.stringify({ transaction: transactionId, currency: "GHS" }),
  });
}
