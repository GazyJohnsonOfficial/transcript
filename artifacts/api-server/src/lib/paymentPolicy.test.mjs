import assert from "node:assert/strict";
import test from "node:test";
import {
  PENDING_PAYMENT_TTL_MS,
  isExpiredPendingPayment,
} from "./paymentPolicy.ts";

const now = Date.now();

test("pending payments are fresh within the TTL", () => {
  assert.equal(isExpiredPendingPayment(new Date(now - 60_000), now), false);
  assert.equal(isExpiredPendingPayment(new Date(now - PENDING_PAYMENT_TTL_MS + 1), now), false);
});

test("pending payments expire after the TTL", () => {
  assert.equal(isExpiredPendingPayment(new Date(now - PENDING_PAYMENT_TTL_MS - 1), now), true);
  assert.equal(isExpiredPendingPayment(new Date(now - 24 * 60 * 60 * 1000), now), true);
});
