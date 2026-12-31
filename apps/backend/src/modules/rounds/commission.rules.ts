import { type AdminRoundCommission, RoundStatus } from '@bulk/shared';

/**
 * What a job earns us (FEAT-056, ADR-0066). Pure, so every rounding is unit-testable. The reports
 * do the same sum in SQL (commission-reports.service.ts); change both together.
 */

/** Statuses in which a job has a vendor, and so a commission. CANCELLED earns nothing. */
export const COMMISSION_STATUSES: readonly RoundStatus[] = [
  RoundStatus.ASSIGNED,
  RoundStatus.DELIVERED,
  RoundStatus.RATED,
];

/** Statuses in which the work is done: commission is earned, and can be settled. */
export const DELIVERED_STATUSES: readonly RoundStatus[] = [RoundStatus.DELIVERED, RoundStatus.RATED];

/**
 * `price × units × rate`, rounded ONCE to a whole rupee, half up. BigInt, so no product of the
 * three can lose a digit. Never add up amounts per resident: each would round on its own.
 */
export function commissionAmount(price: number, units: number, bps: number): number {
  return Number((BigInt(price) * BigInt(units) * BigInt(bps) + 5_000n) / 10_000n);
}

/** The columns a job's commission is worked out from. */
export interface CommissionInput {
  status: string;
  vendorId: string | null;
  finalPrice: number | null;
  commissionBps: number | null;
  commissionSettled: number | null;
  commissionSettledAt: Date | null;
  participants: ReadonlyArray<{ units: number; paymentCollectedAt: Date | null }>;
}

/** One job's commission for the admin, or null while it has no vendor or once it is cancelled. */
export function computeCommission(round: CommissionInput): AdminRoundCommission | null {
  if (round.vendorId === null || !COMMISSION_STATUSES.some((status) => status === round.status)) {
    return null;
  }
  const price = round.finalPrice ?? 0;
  const bps = round.commissionBps ?? 0;
  let allUnits = 0;
  let paidUnits = 0;
  for (const { units, paymentCollectedAt } of round.participants) {
    allUnits += units;
    if (paymentCollectedAt !== null) paidUnits += units;
  }
  const delivered = DELIVERED_STATUSES.some((status) => status === round.status);
  const earned = delivered ? commissionAmount(price, paidUnits, bps) : 0;
  return {
    bps: round.commissionBps,
    earned,
    expected: commissionAmount(price, allUnits, bps) - earned,
    settled: round.commissionSettled,
    settledAt: round.commissionSettledAt?.toISOString() ?? null,
    outstanding: earned - (round.commissionSettled ?? 0),
  };
}
