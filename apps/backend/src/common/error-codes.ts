/**
 * Canonical error codes for the standard API envelope. Extend as domains land.
 */
export const ErrorCode = {
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  BAD_REQUEST: 'BAD_REQUEST',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  // Auth / onboarding (FEAT-001)
  INVALID_INVITE_CODE: 'INVALID_INVITE_CODE',
  OTP_INVALID: 'OTP_INVALID',
  OTP_EXPIRED: 'OTP_EXPIRED',
  OTP_LOCKED: 'OTP_LOCKED',
  OTP_RATE_LIMITED: 'OTP_RATE_LIMITED',
  /** FEAT-046: the SMS gateway refused or timed out; nothing provider-specific reaches the client. */
  OTP_DELIVERY_FAILED: 'OTP_DELIVERY_FAILED',
  /** FEAT-047: a daily OTP cap (per phone or server-wide) is spent until midnight IST. */
  OTP_DAILY_LIMIT: 'OTP_DAILY_LIMIT',
  /** FEAT-045 (ADR-0052): too many wrong invite codes from this client. */
  INVITE_CHECK_RATE_LIMITED: 'INVITE_CHECK_RATE_LIMITED',
  TOKEN_REVOKED: 'TOKEN_REVOKED',
  // Admin sign-in (FEAT-012)
  NOT_AN_ADMIN: 'NOT_AN_ADMIN',
  // Catalog (FEAT-002)
  SERVICE_SLUG_TAKEN: 'SERVICE_SLUG_TAKEN',
  // Rounds (FEAT-003)
  ROUND_ALREADY_OPEN: 'ROUND_ALREADY_OPEN',
  ROUND_CLOSED: 'ROUND_CLOSED',
  // Rounds lifecycle (FEAT-004)
  INVALID_ROUND_TRANSITION: 'INVALID_ROUND_TRANSITION',
  // Super-admin dashboard (FEAT-005)
  VENDOR_INACTIVE: 'VENDOR_INACTIVE',
  PAYMENT_NOT_ALLOWED: 'PAYMENT_NOT_ALLOWED',
  PAYMENTS_COLLECTED: 'PAYMENTS_COLLECTED',
  // Commission per job (FEAT-056, ADR-0066)
  /** The job's status, or a missing rate, does not allow this change. */
  COMMISSION_NOT_ALLOWED: 'COMMISSION_NOT_ALLOWED',
  /** The rate cannot be removed while the job is marked as settled. */
  COMMISSION_SETTLED: 'COMMISSION_SETTLED',
  // Ratings (FEAT-007)
  NOT_A_PARTICIPANT: 'NOT_A_PARTICIPANT',
  ROUND_NOT_DELIVERED: 'ROUND_NOT_DELIVERED',
  // Web push (FEAT-020)
  PUSH_DISABLED: 'PUSH_DISABLED',
  // Sign in with WhatsApp (FEAT-027, ADR-0038)
  WHATSAPP_LOGIN_DISABLED: 'WHATSAPP_LOGIN_DISABLED',
  WHATSAPP_WEBHOOK_SIGNATURE: 'WHATSAPP_WEBHOOK_SIGNATURE',
  /** FEAT-035 (ADR-0045): an admin switched this account off. */
  ACCOUNT_DISABLED: 'ACCOUNT_DISABLED',
  /** FEAT-036 (ADR-0046): a platform admin (no society) called a society-only endpoint. */
  NO_SOCIETY: 'NO_SOCIETY',
  /** FEAT-057 (ADR-0067): too many waitlist sign-ups from this client address. */
  WAITLIST_RATE_LIMITED: 'WAITLIST_RATE_LIMITED',
} as const;

export type ErrorCodeValue = (typeof ErrorCode)[keyof typeof ErrorCode];

/** Map an HTTP status to a default machine-readable error code. */
export function errorCodeForStatus(status: number): ErrorCodeValue {
  switch (status) {
    case 400:
      return ErrorCode.BAD_REQUEST;
    case 401:
      return ErrorCode.UNAUTHORIZED;
    case 403:
      return ErrorCode.FORBIDDEN;
    case 404:
      return ErrorCode.NOT_FOUND;
    case 409:
      return ErrorCode.CONFLICT;
    case 422:
      return ErrorCode.VALIDATION_ERROR;
    default:
      return ErrorCode.INTERNAL_ERROR;
  }
}
