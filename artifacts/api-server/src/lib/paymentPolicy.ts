export const PENDING_PAYMENT_TTL_MS = 30 * 60 * 1000;

export function isExpiredPendingPayment(
  createdAt: Date,
  now: number = Date.now(),
): boolean {
  return now - createdAt.getTime() > PENDING_PAYMENT_TTL_MS;
}
