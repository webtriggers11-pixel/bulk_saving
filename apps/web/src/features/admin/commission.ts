import { COMMISSION_STEP_BPS, MAX_COMMISSION_BPS } from '@bulk/shared';

/**
 * Percent ↔ basis points (FEAT-056, ADR-0066): 12.5% is 1250. This is the only place that converts.
 * It works on the digits as typed and never multiplies a decimal, so 12.5 is 1250 and not
 * 1249.9999999999998.
 */

const COMMISSION_ERROR = `Enter 0 to ${MAX_COMMISSION_BPS / 100}, in steps of ${COMMISSION_STEP_BPS / 100}, or leave it empty.`;

/** What was typed in a "Commission (%)" field. Empty means none, which is not the same as 0. */
export function parseCommission(text: string): { bps: number | null } | { error: string } {
  const trimmed = text.trim();
  if (trimmed === '') return { bps: null };
  const match = /^(\d{1,3})(?:\.(\d*))?$/.exec(trimmed);
  if (!match) return { error: COMMISSION_ERROR };
  const decimals = (match[2] ?? '').replace(/0+$/, '');
  if (decimals.length > 2) return { error: COMMISSION_ERROR };
  const bps = Number(match[1]) * 100 + Number(decimals.padEnd(2, '0'));
  return bps <= MAX_COMMISSION_BPS && bps % COMMISSION_STEP_BPS === 0 ? { bps } : { error: COMMISSION_ERROR };
}

/** The text to put in the field: `1250` → "12.5", none → "". */
export function commissionInput(bps: number | null): string {
  if (bps === null) return '';
  const decimals = String(bps % 100).padStart(2, '0').replace(/0+$/, '');
  return `${Math.floor(bps / 100)}${decimals ? `.${decimals}` : ''}`;
}

/** For reading: `1250` → "12.5%". */
export function formatCommissionRate(bps: number): string {
  return `${commissionInput(bps)}%`;
}

/** A report month: "2026-12" → "December 2026". */
export function formatMonth(month: string): string {
  const [year, number] = month.split('-').map(Number);
  return new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, number - 1, 1)),
  );
}
