import { type CommissionInput, commissionAmount, computeCommission } from './commission.rules';

/**
 * The commission sum (FEAT-056, ADR-0066): one rounding per job, half up; earned on paid units once
 * the job is delivered; nothing without a vendor, a rate, or on a cancelled job.
 */
describe('commissionAmount', () => {
  it.each<[string, number, number, number, number]>([
    ['a plain 12.5%', 800, 6, 1250, 600],
    ['0% is nothing', 800, 6, 0, 0],
    ['no units is nothing', 800, 0, 1250, 0],
    ['exactly half a rupee rounds up', 1, 1, 5000, 1],
    ['just under half rounds down', 499, 1, 10, 0],
    ['1.25 rounds down', 10, 1, 1250, 1],
    ['2.5 rounds up, not to even', 5, 1, 5000, 3],
    ['0.5% of ₹99 is 0.495', 99, 1, 50, 0],
    ['0.5% of ₹100 is 0.5', 100, 1, 50, 1],
  ])('%s', (_label, price, units, bps, expected) => {
    expect(commissionAmount(price, units, bps)).toBe(expected);
  });

  it('stays exact at the largest price, where price × units × rate passes 2^53', () => {
    expect(commissionAmount(1_000_000, 2_000_001, 4_950)).toBe(990_000_495_000);
    expect(commissionAmount(999_999, 2_000_001, 4_950)).toBe(989_999_505_000);
  });
});

describe('computeCommission', () => {
  const PAID = new Date('2026-12-01T10:00:00.000Z');

  /** ₹800 a unit at 12.5%: 4 units paid, 2 not. */
  const job = (over: Partial<CommissionInput> = {}): CommissionInput => ({
    status: 'DELIVERED',
    vendorId: 'ven_1',
    finalPrice: 800,
    commissionBps: 1250,
    commissionSettled: null,
    commissionSettledAt: null,
    participants: [
      { units: 4, paymentCollectedAt: PAID },
      { units: 2, paymentCollectedAt: null },
    ],
    ...over,
  });

  it.each(['DELIVERED', 'RATED'])('%s: earned on the paid units, expected on the rest', (status) => {
    expect(computeCommission(job({ status }))).toEqual({
      bps: 1250,
      earned: 400,
      expected: 200,
      settled: null,
      settledAt: null,
      outstanding: 400,
    });
  });

  it('ASSIGNED: nothing is earned yet, though units are paid; all of it is expected', () => {
    expect(computeCommission(job({ status: 'ASSIGNED' }))).toMatchObject({ earned: 0, expected: 600, outstanding: 0 });
  });

  it('rounds the job once, not each resident', () => {
    // Three residents at ₹1 and 50%: 1.5 → 2. Rounded one by one it would be 3.
    const participants = [1, 2, 3].map(() => ({ units: 1, paymentCollectedAt: PAID }));
    expect(computeCommission(job({ finalPrice: 1, commissionBps: 5000, participants }))).toMatchObject({ earned: 2, expected: 0 });
  });

  it('earned and expected add up to the commission on every unit', () => {
    // ₹1 at 50%: 1 paid unit is 0.5 → 1; both units are exactly 1. So nothing more is expected.
    const participants = [
      { units: 1, paymentCollectedAt: PAID },
      { units: 1, paymentCollectedAt: null },
    ];
    expect(computeCommission(job({ finalPrice: 1, commissionBps: 5000, participants }))).toMatchObject({ earned: 1, expected: 0 });
  });

  it('settled comes off what is outstanding, and shows a difference either way', () => {
    const settledAt = new Date('2026-12-05T10:00:00.000Z');
    expect(computeCommission(job({ commissionSettled: 400, commissionSettledAt: settledAt }))).toMatchObject({
      settled: 400,
      settledAt: '2026-12-05T10:00:00.000Z',
      outstanding: 0,
    });
    expect(computeCommission(job({ commissionSettled: 250, commissionSettledAt: settledAt }))).toMatchObject({ outstanding: 150 });
    expect(computeCommission(job({ commissionSettled: 600, commissionSettledAt: settledAt }))).toMatchObject({ outstanding: -200 });
  });

  it('no rate: the job has a commission to set, and every amount is 0', () => {
    expect(computeCommission(job({ commissionBps: null }))).toEqual({
      bps: null,
      earned: 0,
      expected: 0,
      settled: null,
      settledAt: null,
      outstanding: 0,
    });
  });

  it('a rate of 0 is a rate, not "none"', () => {
    expect(computeCommission(job({ commissionBps: 0 }))).toMatchObject({ bps: 0, earned: 0, expected: 0 });
  });

  it.each<[string, Partial<CommissionInput>]>([
    ['cancelled, though it had a vendor and a rate', { status: 'CANCELLED' }],
    ['closed, no vendor yet', { status: 'CLOSED_MET', vendorId: null, finalPrice: null, commissionBps: null }],
    ['open', { status: 'OPEN', vendorId: null, finalPrice: null, commissionBps: null }],
  ])('null when %s', (_label, over) => {
    expect(computeCommission(job(over))).toBeNull();
  });
});
