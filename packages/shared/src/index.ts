/**
 * @bulk/shared — types shared by both apps (apps/backend and apps/web).
 * Keep this surface trivial for CHORE-001: the standard API envelope plus a
 * demo health type. Real DTOs/enums arrive with FEAT-001+.
 */

/** Error payload carried by a failed API response. */
export interface ApiError {
  code: string;
  message: string;
}

/**
 * Standard API envelope returned by every backend endpoint.
 * Success: `{ success: true, data }`. Failure: `{ success: false, error }`.
 */
export type ApiResponse<T> =
  | { success: true; data: T }
  | { success: false; error: ApiError };

/** Demo payload returned by GET /health. */
export interface HealthStatus {
  status: 'ok';
  service: string;
  timestamp: string;
}

/**
 * Resident role. Mirrors the Prisma `Role` enum. Exported as a const + type so
 * both apps get a runtime value and a static type from the same name.
 */
export const Role = {
  RESIDENT: 'RESIDENT',
  SUPER_ADMIN: 'SUPER_ADMIN',
} as const;
export type Role = (typeof Role)[keyof typeof Role];

/**
 * Safe, client-facing view of a resident. NEVER carries internal/secret fields
 * (no OTP state, no tokens) — only what a client may see about a profile.
 */
export interface ResidentDto {
  id: string;
  /** FEAT-036 (ADR-0046): null for a platform admin, who belongs to no society. */
  societyId: string | null;
  phone: string;
  name: string | null;
  role: Role;
  verifiedAt: string | null;
  createdAt: string;
}

/** Minimal society view returned alongside a resident profile. */
export interface SocietyDto {
  id: string;
  name: string;
  city: string;
}

/** `POST /auth/otp/request` body. `societyId` is derived from `inviteCode`, never sent. */
export interface OtpRequestBody {
  inviteCode: string;
  phone: string;
}

/**
 * `POST /auth/otp/request` success payload — `{ requested: true }` and nothing else.
 *
 * The OTP is never returned, in any environment (ADR-0007, restored by ADR-0020). The
 * short-lived `devCode` field that CHORE-002 added has been removed: the local
 * affordance now lives in the stub SMS channel, which a real provider replaces, so the
 * production auth path contains no bypass to reason about.
 */
export interface OtpRequestResponse {
  requested: true;
}

/** `POST /auth/invite/check` body (FEAT-045, ADR-0052): is this invite code one a society answers to? */
export interface InviteCheckBody {
  inviteCode: string;
}

/**
 * `POST /auth/invite/check` success payload. Nothing about the society: a name would hand
 * society names to anyone guessing codes (ADR-0052). A wrong code is a 400 INVALID_INVITE_CODE.
 */
export interface InviteCheckResponse {
  valid: true;
}

/** `POST /auth/otp/verify` body. */
export interface OtpVerifyBody {
  inviteCode: string;
  phone: string;
  code: string;
  /** Required (FEAT-048, ADR-0057): every resident is known by name; trimmed, 1-80 chars. */
  name: string;
}

/**
 * `POST /auth/admin/otp/request` body (FEAT-012, ADR-0023).
 *
 * No invite code: that is a resident's credential, and it is also how the resident path
 * learns which society is meant. An admin already has a row, and that row names the
 * society — so `societyId` is derived from it server-side, never sent (ADR-0003).
 */
export interface AdminOtpRequestBody {
  phone: string;
}

/** `POST /auth/admin/otp/verify` body. No `name`: this path never creates a resident. */
export interface AdminOtpVerifyBody {
  phone: string;
  code: string;
}

/** A pair of JWTs returned by verify / refresh. */
export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

/** `POST /auth/otp/verify` success payload — tokens + the caller's own profile. */
export interface AuthResult extends AuthTokens {
  resident: ResidentDto;
}

/** `POST /auth/refresh` body — and `POST /auth/sign-out`'s, which names the session to end. */
export interface RefreshBody {
  refreshToken: string;
}

/**
 * `POST /auth/sign-out` payload (BUG-017, ADR-0034). `signedOut` is false only when the
 * token could not be read or belongs to someone else; an already-ended session is true.
 */
export interface SignOutResponse {
  signedOut: boolean;
}

/** `GET /me` success payload. */
export interface MeResponse {
  resident: ResidentDto;
  /** FEAT-036 (ADR-0046): null for a platform admin. */
  society: SocietyDto | null;
}

/**
 * The closed list of service categories (FEAT-014, ADR-0025). Create requires one and
 * update validates one, so the resident catalog cannot grow a "Home" section next to
 * "Home Care" from a typo. Extending it is a one-line change here. `Bulk Staples` is the
 * grocery pilot: a single product in a fixed pack, pooled like any other service.
 *
 * The web app holds a copy (it cannot import runtime values from this package) and a
 * test pins it to this one.
 */
export const SERVICE_CATEGORIES = [
  'Appliances',
  'Home Care',
  'Renovation',
  'Utilities',
  'Vehicle',
  'Bulk Staples',
] as const;
export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];

/**
 * Resident-facing view of a service available in the caller's society (FEAT-002).
 * Returned by `GET /catalog` — one entry per enabled offering ⋈ active service.
 * `indicativePrice` is display-only (integer rupees), present only when set for
 * the society's offering; it is NOT the group-buy round price (that's FEAT-003).
 * It is a price PER UNIT, so it must always be shown with the unit label (V2 P1-C):
 * "From ₹3,500" for a service priced per room is a number with no meaning.
 */
export interface ServiceDto extends ServiceUnitLabels {
  id: string;
  name: string;
  slug: string;
  description: string;
  category: string;
  imageUrl?: string;
  indicativePrice?: number;
  /**
   * FEAT-022: residents of the caller's society asking for a round of this service, and
   * whether the caller is one of them. Only asks still waiting count — they are cleared
   * when a round opens.
   */
  demand: ServiceDemand;
}

export interface ServiceDemand {
  askCount: number;
  askedByMe: boolean;
}

/**
 * Full super-admin view of a master service (FEAT-002). Includes the moderation
 * fields (`active`, timestamps) that the resident-facing {@link ServiceDto} omits.
 */
export interface AdminServiceDto extends ServiceUnitLabels {
  id: string;
  name: string;
  slug: string;
  description: string;
  category: string;
  imageUrl: string | null;
  active: boolean;
  /** FEAT-051 (ADR-0061): offered in every society, unless an admin turned it off in one. */
  basic: boolean;
  /** FEAT-051: societies with no offering row yet, i.e. how many get it when `basic` is switched on. */
  societiesWithout: number;
  /** FEAT-054 (ADR-0064): due again this many months after a delivered job. Null = never. */
  repeatMonths: number | null;
  createdAt: string;
  updatedAt: string;
  /** Per-society availability (FEAT-014). A society with no row has never been offered it. */
  offerings: ServiceOfferingDto[];
}

/**
 * `POST /admin/services` body — create a master service. The unit fields are optional:
 * omitting them yields `unit` / `units`, i.e. exactly the pre-FEAT-010 wording.
 */
export interface CreateServiceBody {
  name: string;
  slug: string;
  description: string;
  category: ServiceCategory;
  imageUrl?: string;
  /** FEAT-051: default false. */
  basic?: boolean;
  /** FEAT-054: 1 to {@link MAX_REPEAT_MONTHS}; left out = never due. */
  repeatMonths?: number;
  unitLabel?: string;
  unitLabelPlural?: string;
  unitDescription?: string;
}

/** `PATCH /admin/services/:id` body — update fields / toggle active (all optional). */
export interface UpdateServiceBody {
  name?: string;
  slug?: string;
  description?: string;
  category?: ServiceCategory;
  imageUrl?: string | null;
  active?: boolean;
  /** FEAT-051: true also offers it in every society that has no offering row. False changes no society. */
  basic?: boolean;
  /** FEAT-054: null = never due. */
  repeatMonths?: number | null;
  unitLabel?: string;
  unitLabelPlural?: string;
  unitDescription?: string | null;
}

/** Longest "repeat every" the admin can set on a service (FEAT-054). */
export const MAX_REPEAT_MONTHS = 24;

/** FEAT-054 (ADR-0064): one of the caller's services that is due again. `GET /catalog/due`, longest due first. */
export interface DueServiceDto {
  service: RoundServiceSummary;
  /** The service's "repeat every", in months. */
  repeatMonths: number;
  /** When they last had it (ISO). */
  lastDoneAt: string;
  /** The IST date it fell due, `YYYY-MM-DD`. */
  dueOn: string;
  /** They are waiting for a round of it already. */
  askedByMe: boolean;
  /** The round open for it in their society, which they can join. */
  openRoundId: string | null;
}

/** FEAT-054: how many residents of one society are due for one service. `GET /admin/services/due`: most first, a page at a time, no names. */
export interface AdminDueService {
  society: { id: string; name: string };
  service: { id: string; name: string; slug: string };
  dueCount: number;
}

/** Super-admin view of a per-society offering (FEAT-002). */
export interface ServiceOfferingDto {
  id: string;
  societyId: string;
  serviceId: string;
  enabled: boolean;
  indicativePrice: number | null;
}

/** `PUT /admin/societies/:societyId/offerings/:serviceId` body — upsert an offering. */
export interface UpsertOfferingBody {
  enabled: boolean;
  indicativePrice?: number | null;
}

/* ---------------------------------------------------------------------------
 * Group-buy rounds (FEAT-003, ADR-0010)
 * ------------------------------------------------------------------------- */

/**
 * Round status. Mirrors the Prisma `RoundStatus` enum (FEAT-004, ADR-0011). The
 * full lifecycle: OPEN → CLOSED_MET | CLOSED_EXPIRED → ASSIGNED → DELIVERED →
 * RATED, plus CANCELLED (reachable by admin from any pre-DELIVERED state).
 * Exported as a const + type so both apps share one name.
 */
export const RoundStatus = {
  OPEN: 'OPEN',
  CLOSED_MET: 'CLOSED_MET',
  CLOSED_EXPIRED: 'CLOSED_EXPIRED',
  ASSIGNED: 'ASSIGNED',
  DELIVERED: 'DELIVERED',
  RATED: 'RATED',
  CANCELLED: 'CANCELLED',
} as const;
export type RoundStatus = (typeof RoundStatus)[keyof typeof RoundStatus];

/** One price tier of a round: `price` (integer rupees) applies once `threshold` units are pledged. */
export interface RoundTierDto {
  threshold: number;
  price: number;
}

/**
 * What ONE unit of a service is (FEAT-010, ADR-0019). Carried on every service shape,
 * because `units` is the currency of the mechanic: thresholds count them and
 * `finalPrice × units` bills them, so every screen that shows a count needs the word
 * for it. Plural is STORED, never derived — "1 flats" is how a bill loses trust.
 */
export interface ServiceUnitLabels {
  /** Singular, e.g. `room`, `AC unit`, `flat`. Defaults to `unit`. */
  unitLabel: string;
  /** Plural, e.g. `rooms`. Defaults to `units`. */
  unitLabelPlural: string;
  /** Optional scope sentence — "One room, walls only, up to 12×12 ft". */
  unitDescription: string | null;
}

/** Compact service summary embedded in a {@link RoundDto} (mirrors the round's service). */
export interface RoundServiceSummary extends ServiceUnitLabels {
  id: string;
  name: string;
  slug: string;
  category: string;
  imageUrl?: string;
}

/**
 * Resident-facing view of a group-buy round (`GET /rounds`, join/update/leave).
 * `currentPrice` is the price of the highest tier whose threshold is met (or the
 * lowest tier's starting price when below the first threshold). `nextTier` is the
 * next threshold to unlock, absent once the top tier is reached. `myUnits` is the
 * caller's own pledged units (0 if not joined). `deadline` is an ISO timestamp.
 */
export interface RoundDto {
  id: string;
  service: RoundServiceSummary;
  status: RoundStatus;
  unitsCount: number;
  currentPrice: number;
  nextTier?: RoundTierDto;
  deadline: string;
  tiers: RoundTierDto[];
  myUnits: number;
  /**
   * The negotiated per-unit price (integer ₹) once the admin has assigned a vendor;
   * null until then (BUG-010). When set, THIS is what the resident pays — `currentPrice`
   * is only the tier the round reached while open, and showing it after assignment told
   * a resident ₹900 for a job negotiated at ₹680.
   */
  finalPrice: number | null;
  /** FEAT-039 (ADR-0048): why the admin cancelled it; null unless CANCELLED. */
  cancelReason: string | null;
}

/** `POST /admin/rounds/:id/cancel` (FEAT-039): the reason is required. */
export interface CancelRoundBody {
  reason: string;
}

/** `POST /admin/rounds/:id/reopen` (FEAT-039): a CANCELLED round, open again until `deadline`. */
export interface ReopenRoundBody {
  deadline: string;
}

/** `POST /admin/rounds` body — open a round for a (society, service) with tiers. */
export interface CreateRoundBody {
  societyId: string;
  serviceId: string;
  deadline: string;
  tiers: RoundTierDto[];
}

/** `PATCH /admin/rounds/:id` (FEAT-038, ADR-0047): OPEN rounds only; society and service are fixed. */
export interface UpdateRoundBody {
  deadline?: string;
  tiers?: RoundTierDto[];
}

/* ---------------------------------------------------------------------------
 * Post-service rating (FEAT-007, ADR-0017)
 * ------------------------------------------------------------------------- */

/** One resident's rating of one delivered round. `stars` is an integer 1–5. */
export interface RatingDto {
  id: string;
  roundId: string;
  residentId: string;
  stars: number;
  comment: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Cap on a rating comment, shared so the client input limit and the server's
 * validation cannot drift apart (they were two separate literals — V2 P2).
 */
export const MAX_RATING_COMMENT = 500;

/**
 * Caps on the FEAT-010 unit fields. The label cap is 16, not 24, because the label
 * appears up to FIVE times in one closing-soon SMS: at 24 the worst realistic body
 * measured 314 of 320 characters, so a slightly longer service name truncated the
 * "won't go ahead" consequence off the end (V2 P2).
 */
/**
 * Cap on an offering's indicative price (whole rupees). The column is a 32-bit Int, so
 * without a cap a stray extra zero reached Prisma and came back as an unreadable 500
 * (FEAT-014 V2 P2). ₹1 crore is far above any per-unit price this catalog will carry.
 */
export const MAX_INDICATIVE_PRICE = 10_000_000;

export const MAX_UNIT_LABEL = 16;
export const MAX_UNIT_DESCRIPTION = 140;

/** `PUT /rounds/:id/rating` body. Creates or replaces the caller's own rating. */
export interface RateRoundBody {
  stars: number;
  comment?: string;
}

/**
 * `GET /rounds/mine` — a round the caller has joined, in ANY status, plus the
 * rating they left (null until they rate). The resident feed (`GET /rounds`) stays
 * OPEN-only; this is the "My Requests" view.
 */
export interface MyRoundDto extends RoundDto {
  myRating: RatingDto | null;
}

/** An aggregate of ratings. `average` is rounded to one decimal, null when count is 0. */
export interface RatingSummary {
  average: number | null;
  count: number;
}

/** `POST`/`PATCH /rounds/:id/join` body — pledge (or change) a number of units (>=1). */
export interface JoinRoundBody {
  units: number;
}

/* ---------------------------------------------------------------------------
 * Super-admin dashboard (FEAT-005, ADR-0012)
 * ------------------------------------------------------------------------- */

/** A vendor (global, city-level; admin-managed, no login). Deactivate instead of delete. */
export interface VendorDto {
  id: string;
  name: string;
  phone: string;
  category: string | null;
  notes: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  /** Average of every rating on this vendor's rounds, 1 decimal; null when unrated (FEAT-007). */
  averageRating: number | null;
  /** How many ratings that average is based on — never read the average without it. */
  ratingCount: number;
  /** FEAT-056 (ADR-0066): the usual commission in basis points (1250 = 12.5%); null = not agreed. */
  commissionBps: number | null;
}

/** `POST /admin/vendors` body. */
export interface CreateVendorBody {
  name: string;
  phone: string;
  category?: string;
  notes?: string;
  /** FEAT-056: 0 to {@link MAX_COMMISSION_BPS} in steps of {@link COMMISSION_STEP_BPS}. */
  commissionBps?: number;
}

/** Highest commission (50%), in basis points, and the smallest step (0.5%). FEAT-056. */
export const MAX_COMMISSION_BPS = 5000;
export const COMMISSION_STEP_BPS = 50;

/** `PATCH /admin/vendors/:id` body; all fields optional, null clears an optional field. */
export interface UpdateVendorBody {
  name?: string;
  phone?: string;
  category?: string | null;
  notes?: string | null;
  active?: boolean;
  /** FEAT-056: changes the usual rate only; jobs already assigned keep theirs. */
  commissionBps?: number | null;
}

/** `GET /admin/societies` row. */
export interface AdminSocietyDto {
  id: string;
  name: string;
  city: string;
  inviteCode: string;
}

/**
 * A society as the Societies screens show it (FEAT-032, ADR-0043): the list row plus how many
 * residents and rounds hang off it, which is also what decides whether it may be deleted.
 */
export interface AdminSocietyDetailDto extends AdminSocietyDto, SocietyAddressFields {
  /** FEAT-035: an inactive society's code admits nobody. */
  active: boolean;
  residentCount: number;
  roundCount: number;
  createdAt: string;
}

/**
 * A society's postal address and contact (FEAT-043, ADR-0050). Every field is null on a
 * society created before FEAT-043 until an admin fills it in.
 */
export interface SocietyAddressFields {
  /** Building / street, e.g. "Plot 12, Baner Road". */
  addressLine1: string | null;
  /** Area / locality. */
  addressLine2: string | null;
  landmark: string | null;
  /** One of {@link INDIAN_STATES}. */
  state: string | null;
  /** Six digits, not starting with 0. */
  pincode: string | null;
  /** Canonical `+91…` mobile, optional. */
  contactPhone: string | null;
}

/** `POST /admin/societies`. The invite code is generated by the server, never chosen. */
export interface CreateSocietyBody {
  name: string;
  city: string;
  addressLine1: string;
  addressLine2?: string | null;
  landmark?: string | null;
  state: string;
  pincode: string;
  /** Optional; any form `normalisePhone` accepts, stored canonical. Must be an Indian mobile. */
  contactPhone?: string | null;
}

/** `PATCH /admin/societies/:id`. Line 1, state and pincode can be set but never cleared. */
export interface UpdateSocietyBody {
  name?: string;
  city?: string;
  addressLine1?: string;
  addressLine2?: string | null;
  landmark?: string | null;
  state?: string;
  pincode?: string;
  contactPhone?: string | null;
  /** FEAT-035 (ADR-0045 §4). */
  active?: boolean;
}

/** Invite codes: 8 characters from an alphabet without look-alikes (no O/0, I/1/L) — ADR-0043. */
export const INVITE_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const INVITE_CODE_LENGTH = 8;

// ─── Admin: users and access rights (FEAT-033, ADR-0044) ─────────────────────────────

/** A resident as the admin Users screen shows it — across every society. */
export interface AdminResidentDto {
  id: string;
  name: string | null;
  phone: string;
  role: Role;
  /** FEAT-035: a switched-off account cannot sign in or refresh. */
  active: boolean;
  verifiedAt: string | null;
  createdAt: string;
  /** FEAT-036 (ADR-0046): null for a platform admin, who belongs to no society. */
  society: { id: string; name: string } | null;
  /** Pledges in rounds that are not cancelled — what makes a removal refuse (ADR-0044 §5). */
  pledgeCount: number;
}

/** `GET /admin/residents` query. `q` matches name or phone. */
export interface AdminResidentsQuery extends PageQuery {
  q?: string;
  societyId?: string;
  role?: Role;
  /** FEAT-035: active or inactive accounts only. */
  status?: ActiveFilter;
}

/** One pledge on the user detail page (FEAT-035). */
export interface AdminResidentPledgeDto {
  roundId: string;
  serviceName: string;
  status: RoundStatus;
  units: number;
  paid: boolean;
  deadline: string;
  joinedAt: string;
}

/**
 * `GET /admin/residents/:id` (FEAT-035). FEAT-044: the pledges themselves are paged at
 * `GET /admin/residents/:id/pledges`, newest first; `pledgeCount` (live pledges) stays.
 */
export type AdminResidentDetailDto = AdminResidentDto;

/** `PATCH /admin/residents/:id`. `name: null` clears the name. */
/** `POST /admin/admins` (FEAT-036, ADR-0046): a platform admin, in no society. */
export interface CreateAdminBody {
  /** Canonical `+91XXXXXXXXXX` (ADR-0036); the server normalises. */
  phone: string;
  name?: string | null;
}

export interface UpdateResidentBody {
  name?: string | null;
  role?: Role;
  /** FEAT-035 (ADR-0045 §2): false switches the account off and ends its sessions. */
  active?: boolean;
}

/** `GET /admin/overview` (FEAT-034): the console's opening numbers and what is newest. */
export interface AdminOverviewDto {
  societies: number;
  users: number;
  admins: number;
  openRounds: number;
  /** BUG-029: society+service requests waiting for a round (the sidebar badge). */
  waitingAsks: number;
  recentSocieties: AdminSocietyDetailDto[];
  recentUsers: AdminResidentDto[];
}

/** Compact society reference embedded in admin round views. */
export interface AdminSocietySummary {
  id: string;
  name: string;
  city: string;
}

/** Compact vendor reference embedded in admin round views. */
export interface AdminVendorSummary {
  id: string;
  name: string;
  phone: string;
}

/**
 * Payment collection summary for a round. Amounts are integer rupees, computed as
 * `finalPrice × units`, and are 0 until a final price is set (no vendor assigned yet).
 */
export interface AdminRoundPaymentSummary {
  participantsCount: number;
  collectedCount: number;
  collectedAmount: number;
  outstandingAmount: number;
}

/**
 * Super-admin view of a round across societies (`GET /admin/rounds`). `currentPrice` and
 * `nextTier` are the tier pricing at the current unit count (as the residents see it); `finalPrice` is
 * the negotiated per-unit price set at assignment. Timestamps are ISO strings.
 */
export interface AdminRoundSummaryDto {
  id: string;
  status: RoundStatus;
  society: AdminSocietySummary;
  service: RoundServiceSummary;
  unitsCount: number;
  participantsCount: number;
  currentPrice: number;
  nextTier?: RoundTierDto;
  tiers: RoundTierDto[];
  deadline: string;
  createdAt: string;
  vendor: AdminVendorSummary | null;
  finalPrice: number | null;
  assignedAt: string | null;
  deliveredAt: string | null;
  payments: AdminRoundPaymentSummary;
  /** FEAT-039 (ADR-0048): the cancel reason and when, while CANCELLED. */
  cancelReason: string | null;
  cancelledAt: string | null;
  /** FEAT-039: a CANCELLED round that never had a vendor or a collected payment can reopen. */
  canReopen: boolean;
}

/** One resident's participation as seen by the super-admin (includes PII: admin-only). */
export interface AdminRoundParticipantDto {
  id: string;
  resident: { id: string; name: string | null; phone: string };
  units: number;
  /** `finalPrice × units`, or null until a final price is set. */
  amountDue: number | null;
  paymentCollected: boolean;
  paymentCollectedAt: string | null;
  joinedAt: string;
  /** What this resident thought of the job, or null if they have not rated (FEAT-007). */
  rating: { stars: number; comment: string | null; ratedAt: string } | null;
}

/**
 * `GET /admin/rounds/:id`: the summary, payment totals and the round's ratings. FEAT-044: the
 * participants are paged at `GET /admin/rounds/:id/participants` (joined first).
 */
export interface AdminRoundDetailDto extends AdminRoundSummaryDto {
  /** Average + count over this round's ratings (FEAT-007). */
  ratings: RatingSummary;
  /** FEAT-056: null until a vendor is assigned, and on a cancelled round. */
  commission: AdminRoundCommission | null;
}

/**
 * FEAT-056 (ADR-0066): what one job earns us, integer rupees. Admin only: never on a type a resident
 * receives. `earned` counts the units marked as paid once the job is delivered; `expected` is what
 * the remaining units would add.
 */
export interface AdminRoundCommission {
  /** Basis points; null = "No commission set", and every amount is then 0. */
  bps: number | null;
  earned: number;
  expected: number;
  /** What the vendor has paid us for it, or null if it is not settled. */
  settled: number | null;
  settledAt: string | null;
  /** `earned` minus `settled`. Negative if paid marks were removed after settling. */
  outstanding: number;
}

/** `PATCH /admin/rounds/:id/commission`: the rate, the settled amount, or both. Null clears. */
export interface UpdateCommissionBody {
  bps?: number | null;
  settled?: number | null;
}

/** Sums over delivered jobs (FEAT-056), integer rupees. */
export interface CommissionTotals {
  jobs: number;
  earned: number;
  settled: number;
  outstanding: number;
}

/** `GET /admin/reports/commission`. */
export interface AdminCommissionReportDto {
  totals: CommissionTotals;
  /** Delivered jobs with no rate: they are in no total. */
  jobsWithoutRate: number;
  /** By IST month of delivery (`YYYY-MM`), newest first, the last 12 that have a job. */
  byMonth: Array<CommissionTotals & { month: string }>;
}

/** What `GET /admin/reports/commission/by/:group` groups on. */
export type CommissionGroup = 'vendor' | 'society';

/** One vendor's or society's totals, by name, a page at a time (FEAT-056). */
export interface AdminCommissionRow extends CommissionTotals {
  id: string;
  name: string;
}

/** `GET /admin/societies` (FEAT-044): paged by name; `q` matches name, city or PIN code. */
export interface AdminSocietiesQuery extends PageQuery {
  q?: string;
  status?: ActiveFilter;
}

/** `GET /admin/rounds` query filters (all optional). `q` matches service, society or vendor name. */
export interface AdminRoundsQuery extends PageQuery {
  status?: RoundStatus;
  societyId?: string;
  q?: string;
  category?: string;
}

/* ---------------------------------------------------------------------------
 * List filters (FEAT-015, ADR-0026). Every list filters on the server. `q` is a
 * case-insensitive substring search, trimmed; a blank `q` means "no search".
 * ------------------------------------------------------------------------- */

/* ---------------------------------------------------------------------------
 * Pagination (FEAT-025, ADR-0035). Every list endpoint takes `limit` + `cursor` and
 * answers with a Page. Keyset: `cursor` is the id of the last item the client holds.
 * ------------------------------------------------------------------------- */

export const PAGE_LIMIT_DEFAULT = 20;
export const PAGE_LIMIT_MAX = 50;

export interface PageQuery {
  /** 1–50; default 20. */
  limit?: number;
  /** The last item's id from the previous page; omit for the first page. */
  cursor?: string;
}

export interface Page<T> {
  items: T[];
  /** Pass as `cursor` for the next page; null on the last page. */
  nextCursor: string | null;
  /** How many match in all (the filtered, tenant-scoped set). */
  total: number;
}

/** Longest search term any list accepts. */
export const MAX_SEARCH = 80;

/** Active/inactive filter shared by services and vendors. Omitted = both. */
export type ActiveFilter = 'active' | 'inactive';
export const ACTIVE_FILTERS: readonly ActiveFilter[] = ['active', 'inactive'];

/** `GET /admin/services` query. `offeredIn` = a society id: only services enabled there. */
export interface AdminServicesQuery extends PageQuery {
  q?: string;
  category?: string;
  status?: ActiveFilter;
  offeredIn?: string;
}

/** `GET /admin/vendors` query. `q` matches name, phone or notes. */
export interface AdminVendorsQuery extends PageQuery {
  q?: string;
  category?: string;
  status?: ActiveFilter;
}

/** `GET /catalog` query — always within the caller's own society. */
export interface CatalogQuery extends PageQuery {
  q?: string;
  category?: string;
}

/** `POST /admin/rounds/:id/assign` body: vendor + negotiated per-unit price (integer ₹, 1–1,000,000). */
export interface AssignRoundBody {
  vendorId: string;
  finalPrice: number;
  /** FEAT-056: this job's commission. Left out = the vendor's usual rate; null = none agreed. */
  commissionBps?: number | null;
}

/** `PUT /admin/rounds/:roundId/participants/:participantId/payment` body. */
export interface SetPaymentBody {
  collected: boolean;
}

/** Demand pledged in OPEN rounds for one society. */
export interface AdminSocietyDemand {
  society: AdminSocietySummary;
  openRounds: number;
  unitsPledged: number;
  residentsJoined: number;
}

/**
 * FEAT-022: one service residents of one society are asking for. `GET /admin/rounds/asks` gives
 * one pair's (null when nobody is waiting): exactly who opening a round there would add (FEAT-050).
 */
export interface AdminServiceAsk {
  society: { id: string; name: string };
  service: { id: string; name: string; slug: string };
  askCount: number;
  /** When the earliest still-waiting ask was made (ISO) — how long they have waited. */
  since: string;
  /** BUG-029: when the newest ask came in (ISO). The list is sorted on it, newest first. */
  latest: string;
}

/** `GET /admin/dashboard`. */
export interface AdminDashboardDto {
  /** Count of rounds in every status (all 7 keys present, zeros included). */
  statusCounts: Record<RoundStatus, number>;
  /** FEAT-022: services residents are asking for, newest first (top 20; BUG-029). */
  asks: AdminServiceAsk[];
  /** FEAT-037: the 20 most-asked waiting requests (count desc, then newest), ranked over every waiting request. */
  asksMostAsked: AdminServiceAsk[];
  /** BUG-029 V2 P2-1: every waiting request (same source as the sidebar count); `asks` shows the first 20. */
  asksWaiting: number;
  /** Totals over ASSIGNED / DELIVERED / RATED rounds (integer ₹). */
  payments: { collectedAmount: number; outstandingAmount: number };
  /**
   * Platform-wide rating aggregate (FEAT-007) — the BRIEF's success metric
   * ("delivered jobs average ≥ 4.0 / 5"). `{ average: null, count: 0 }` when nobody
   * has rated yet.
   */
  ratings: RatingSummary;
}

/* ---------------------------------------------------------------------------
 * Web push (FEAT-020, ADR-0032)
 * ------------------------------------------------------------------------- */

/** The colour pairs a device can choose (FEAT-019). A push is styled to the device's. */
export const ACCENTS = ['mono', 'ocean', 'aurora', 'bloom', 'sunset', 'forest', 'lagoon'] as const;
export type Accent = (typeof ACCENTS)[number];

/** `POST /push/subscriptions` — what `PushSubscription.toJSON()` gives, plus the accent. */
export interface PushSubscribeBody {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  accent: Accent;
}

/** `DELETE /push/subscriptions` — the device to forget. */
export interface PushUnsubscribeBody {
  endpoint: string;
}

/** `GET /push/vapid-public-key` — null when push is not configured on this server. */
export interface PushConfigDto {
  publicKey: string | null;
}

/** What the service worker receives in a push event (JSON). Never personal data. */
export interface PushPayload {
  title: string;
  body: string;
  /** Path inside the app to open on tap, e.g. `/rounds`. */
  url: string;
  /** Collapses repeats: one visible notification per round. */
  tag: string;
  accent: Accent;
  icon: string;
  badge: string;
}

/* ---------------------------------------------------------------------------
 * In-app notifications (FEAT-052, ADR-0062)
 * ------------------------------------------------------------------------- */

/** One message in the resident's in-app list. `GET /notifications` returns a page, newest first. */
export interface AppNotificationDto {
  id: string;
  title: string;
  body: string;
  /** Path inside the app to open on tap, e.g. `/rounds?join=<id>`. */
  url: string;
  createdAt: string;
  /** Null = unread. */
  readAt: string | null;
}

/** `GET /notifications/unread-count`, and the reply to `POST /notifications/read`. */
export interface UnreadCountDto {
  unread: number;
}

/** Body of `POST /notifications/read`. */
export interface MarkReadBody {
  /** `createdAt` of the newest message on screen. It and everything older is read; a later one stays unread. */
  upTo: string;
}

/** `GET` and `PATCH /notifications/preferences` (the PATCH body has the same shape). */
export interface NotificationPreferencesDto {
  /**
   * Off = no push about group buys the resident has not joined, no reminders, and no "due again"
   * messages (FEAT-054). New group buys still show in the in-app list.
   */
  roundReminders: boolean;
}

/* ---------------------------------------------------------------------------
 * Phone numbers (BUG-019, ADR-0036). Defined HERE, not re-exported from a sibling file:
 * this package builds to CommonJS, and a `export { x } from './y'` becomes a getter that
 * Rollup (the web build) cannot see as a named export.
 * ------------------------------------------------------------------------- */

/**
 * One canonical phone form (BUG-019). India is the default country: a resident types
 * `98765 43210`, `098765-43210`, `+91 98765 43210` or `91 9876543210` and they are all the
 * same person — `+919876543210`. Anything else that is already international (`+…`) is
 * kept as digits behind its `+`; `00` is the international prefix too.
 *
 * Returns null when what is left is not a plausible number (7–15 digits), so callers can
 * refuse it rather than store rubbish. Used by the API before rate limiting, OTP storage
 * and the resident upsert — and by the web, so the number shown back is the one stored.
 */
// A `const`, not a `function`: tsc hoists a function export to the top of the CommonJS file
// as a bare `exports.x = x`, which Rollup's CommonJS detection misses; a const lands in the
// `exports.a = exports.b = void 0` chain like every other runtime export here.
export const normalisePhone = (raw: string): string | null => {
  const trimmed = raw.replace(/[\s().-]/g, '');
  let plus = false;
  let digits = trimmed;
  if (digits.startsWith('+')) {
    plus = true;
    digits = digits.slice(1);
  } else if (digits.startsWith('00')) {
    plus = true;
    digits = digits.slice(2);
  }
  if (!/^\d+$/.test(digits)) return null;
  if (!plus) {
    // An Indian mobile number starts 6–9; a trunk 0 may precede it; `91` may be typed.
    if (digits.length === 10) digits = `91${digits}`;
    else if (digits.length === 11 && digits.startsWith('0')) digits = `91${digits.slice(1)}`;
    else if (!(digits.length === 12 && digits.startsWith('91'))) return null;
  }
  // No country code starts with 0. After 91 a trunk 0 may be typed ("+91 (0) 98765 43210",
  // the business-card form) — it is not part of the number.
  if (digits.startsWith('0')) return null;
  if (/^910[6-9]\d{9}$/.test(digits)) digits = `91${digits.slice(3)}`;
  if (digits.startsWith('91') && !/^91[6-9]\d{9}$/.test(digits)) return null;
  if (digits.length < 7 || digits.length > 15) return null;
  return `+${digits}`;
};

// ─── Society address (FEAT-043, ADR-0050) ────────────────────────────────────────────
/** Indian states and union territories, for the society address. */
export const INDIAN_STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat',
  'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh',
  'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan',
  'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
  'Andaman and Nicobar Islands', 'Chandigarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi',
  'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry',
] as const;

/** An Indian PIN code: six digits, the first not 0. */
export const PINCODE_PATTERN = /^[1-9]\d{5}$/;

/** True when a society has the address FEAT-043 requires (line 1, state, pincode). */
export const hasSocietyAddress = (s: Pick<SocietyAddressFields, 'addressLine1' | 'state' | 'pincode'>): boolean =>
  Boolean(s.addressLine1 && s.state && s.pincode);

/**
 * One-line postal address: "Plot 12, Baner Road, Baner, near Balewadi Phata, Pune, Maharashtra 411045".
 * Blank parts are skipped.
 */
export const formatSocietyAddress = (s: SocietyAddressFields & { city: string }): string => {
  const landmark = s.landmark ? `near ${s.landmark.replace(/^near\s+/i, '')}` : null;
  const statePin = [s.state, s.pincode].filter(Boolean).join(' ');
  return [s.addressLine1, s.addressLine2, landmark, s.city, statePin || null].filter(Boolean).join(', ');
};

// ─── Sign in with WhatsApp — "Tap to verify" (FEAT-027, ADR-0038) ────────────────────
/** `GET /auth/methods`: which sign-in methods this server offers besides the SMS code. */
export interface AuthMethods {
  whatsapp: boolean;
}

/** `POST /auth/wa/start` body (resident door). The admin door's start takes no body. */
export interface WaStartBody {
  inviteCode: string;
}

/**
 * A started WhatsApp sign-in. `requestId` is the browser's secret — the only thing that can
 * collect tokens; `code` rides inside the WhatsApp message and is semi-public; `matchNumber`
 * is what the person must tap in the reply.
 */
export interface WaStartResponse {
  requestId: string;
  code: string;
  waLink: string;
  matchNumber: number;
  expiresAt: string;
}

export type WaLoginStatus = 'pending' | 'awaiting_confirm' | 'confirmed' | 'denied' | 'expired';

/** `GET /auth/wa/status/:requestId`. `confirmed` carries the same payload as an OTP verify. */
export type WaStatusResponse =
  | { status: 'pending' | 'awaiting_confirm' | 'expired' }
  | { status: 'denied'; reason: 'WRONG_NUMBER' | 'NOT_AN_ADMIN' }
  | ({ status: 'confirmed' } & AuthResult);

/** How long a WhatsApp sign-in request lives from start to the tap (seconds). */
export const WA_LOGIN_TTL_SECONDS = 180;

/** The pre-filled message. A `const`, like `normalisePhone` — the web imports it at runtime. */
export const whatsAppLoginMessage = (code: string): string => `My Bulk Saving login code is ${code}`;

/**
 * Every one-time passcode is this many digits, through every door, for every role
 * (FEAT-047, ADR-0055). The API generates and validates it; the web sizes its input from it.
 */
export const OTP_CODE_LENGTH = 6;

// ─── Waitlist (FEAT-057, ADR-0067) ───────────────────────────────────────────────────
/** The most services one person can tick. The page offers fewer. */
export const WAITLIST_MAX_SERVICES = 12;

/** `POST /waitlist` body. Public: the sender has no account and no society here yet. */
export interface JoinWaitlistBody {
  name: string;
  /** Any form `normalisePhone` accepts; must be an Indian mobile. */
  phone: string;
  /** The society as the person writes it. */
  society: string;
  city: string;
  /** Service slugs, or "other". */
  services?: string[];
  /** On the society's managing committee. */
  committee?: boolean;
  /** Must be true: they agreed to be contacted. */
  consent: boolean;
  /** Where they came from: "instagram", "poster". */
  from?: string;
}

/** The same answer for a new sign-up and a repeated one. */
export interface WaitlistJoined {
  joined: true;
}

/** `GET /admin/waitlist` query. `society` is a {@link AdminWaitlistSociety} key. */
export interface AdminWaitlistQuery extends PageQuery {
  q?: string;
  society?: string;
}

export interface AdminWaitlistEntryDto {
  id: string;
  name: string;
  phone: string;
  society: string;
  city: string;
  /** Service names, as the catalog has them now. */
  services: string[];
  committee: boolean;
  from: string | null;
  joinedAt: string;
}

/** One society on the waitlist, under the name most recently written for it. */
export interface AdminWaitlistSociety {
  key: string;
  name: string;
  city: string;
  people: number;
  /** How many of them are on the managing committee. */
  committee: number;
}

/** `GET /admin/waitlist/summary`. Both lists are most first. */
export interface AdminWaitlistSummaryDto {
  people: number;
  societies: number;
  committee: number;
  services: { slug: string; name: string; people: number }[];
  /** `from` is null where the link did not say. */
  sources: { from: string | null; people: number }[];
}
