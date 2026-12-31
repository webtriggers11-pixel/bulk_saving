import { describe, expect, it } from 'vitest';
import { COMMISSION_STEP_BPS, MAX_COMMISSION_BPS } from '@bulk/shared';
import { commissionInput, formatCommissionRate, formatMonth, parseCommission } from './commission';

describe('parseCommission (FEAT-056)', () => {
  it.each<[string, number | null]>([
    ['12.5', 1250],
    ['12', 1200],
    ['12.0', 1200],
    ['12.50', 1250],
    ['12.', 1200],
    [' 10 ', 1000],
    ['0.5', 50],
    ['0', 0],
    ['50', 5000],
    ['', null],
    ['   ', null],
  ])('%j is %j', (text, bps) => {
    expect(parseCommission(text)).toEqual({ bps });
  });

  it.each(['50.5', '51', '100', '12.3', '12.25', '12.501', '-5', 'abc', '12,5', '1e1', '.', '12.5%', '1000'])('refuses %j', (text) => {
    expect(parseCommission(text)).toEqual({ error: 'Enter 0 to 50, in steps of 0.5, or leave it empty.' });
  });

  it('every step survives the round trip', () => {
    for (let bps = 0; bps <= MAX_COMMISSION_BPS; bps += COMMISSION_STEP_BPS) {
      expect(parseCommission(commissionInput(bps))).toEqual({ bps });
    }
  });
});

describe('showing a commission (FEAT-056)', () => {
  it('drops zeros that say nothing, and leaves none empty', () => {
    expect([1250, 1200, 1000, 50, 0].map(commissionInput)).toEqual(['12.5', '12', '10', '0.5', '0']);
    expect(commissionInput(null)).toBe('');
    expect(formatCommissionRate(1250)).toBe('12.5%');
  });

  it('names a report month', () => {
    expect(formatMonth('2026-12')).toBe('December 2026');
    expect(formatMonth('2027-01')).toBe('January 2027');
  });
});
