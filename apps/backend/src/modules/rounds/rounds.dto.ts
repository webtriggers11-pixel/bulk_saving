import { Transform, Type } from 'class-transformer';
import { IsCommissionBps } from '../../common/is-commission-bps';
import { PageQueryDto } from '../../common/pagination';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
  ValidateIf,
} from 'class-validator';
import type {
  AdminRoundsQuery,
  AssignRoundBody,
  CommissionGroup,
  CreateRoundBody,
  JoinRoundBody,
  RateRoundBody,
  RoundTierDto,
  SetPaymentBody,
  UpdateCommissionBody,
  UpdateRoundBody,
  CancelRoundBody,
  ReopenRoundBody,
} from '@bulk/shared';
import { MAX_RATING_COMMENT, MAX_SEARCH, RoundStatus } from '@bulk/shared';

/**
 * One tier in a `POST /admin/rounds` payload. Per-field validation only
 * (threshold >= 1, price >= 1); cross-field rules — non-empty, strictly
 * ascending thresholds — live in the service where the whole set is visible.
 */
export class RoundTierInputDto implements RoundTierDto {
  @IsInt()
  @Min(1)
  threshold!: number;

  @IsInt()
  @Min(1)
  price!: number;
}

/** `POST /admin/rounds` — open a round for a (society, service) with tiers. */
export class CreateRoundDto implements CreateRoundBody {
  @IsString()
  societyId!: string;

  @IsString()
  serviceId!: string;

  @IsISO8601()
  deadline!: string;

  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => RoundTierInputDto)
  tiers!: RoundTierInputDto[];
}

/** `POST /admin/rounds/:id/cancel` (FEAT-039, ADR-0048): a reason is required. */
export class CancelRoundDto implements CancelRoundBody {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(3, 300, { message: 'Give a reason for cancelling (3 to 300 characters).' })
  reason!: string;
}

/** `POST /admin/rounds/:id/reopen` (FEAT-039): a new, future deadline. */
export class ReopenRoundDto implements ReopenRoundBody {
  @IsISO8601()
  deadline!: string;
}

/** `PATCH /admin/rounds/:id` (FEAT-038): deadline and/or tiers; at least one (checked in the service). */
export class UpdateRoundDto implements UpdateRoundBody {
  @ValidateIf((o: UpdateRoundDto) => o.deadline !== undefined)
  @IsISO8601()
  deadline?: string;

  // V2 P3-1: ValidateIf, not IsOptional — `null` must be refused (400), not reach the service.
  @ValidateIf((o: UpdateRoundDto) => o.tiers !== undefined)
  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => RoundTierInputDto)
  tiers?: RoundTierInputDto[];
}

/** Max units one resident may pledge in a single round (v1 guard, FEAT-003). */
export const MAX_UNITS_PER_RESIDENT = 50;

/**
 * `POST`/`PATCH /rounds/:id/join` — pledge (or change) a number of units. The
 * `@Max` is a sane v1 upper bound so a single resident cannot pledge absurd
 * amounts and swing the tier price for everyone.
 */
export class JoinRoundDto implements JoinRoundBody {
  @IsInt()
  @Min(1)
  @Max(MAX_UNITS_PER_RESIDENT)
  units!: number;
}

/** `GET /admin/rounds/asks` query (FEAT-050): one society and one service. */
export class RoundAskQueryDto {
  @IsString()
  @IsNotEmpty()
  societyId!: string;

  @IsString()
  @IsNotEmpty()
  serviceId!: string;
}

/** `GET /admin/rounds` query (FEAT-005): optional status + society filters. */
export class AdminRoundsQueryDto extends PageQueryDto implements AdminRoundsQuery {
  @IsOptional()
  @IsIn(Object.values(RoundStatus))
  status?: RoundStatus;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  societyId?: string;

  // FEAT-015 (ADR-0026): search over service, society and vendor name; exact category.
  @IsOptional()
  @IsString()
  @Length(0, MAX_SEARCH)
  q?: string;

  @IsOptional()
  @IsString()
  @Length(1, 80)
  category?: string;
}

/**
 * Max length of a rating comment (FEAT-007) — one SMS-ish paragraph, not an essay.
 * Re-exported from `@bulk/shared` so the web client's input cap and this validator
 * are the same number by construction (V2 P2).
 */
export { MAX_RATING_COMMENT } from '@bulk/shared';

/**
 * `PUT /rounds/:id/rating` (FEAT-007, ADR-0017): 1–5 stars and an optional note.
 * Integer only — a 4.5 would quietly skew the BRIEF's success metric.
 */
export class RateRoundDto implements RateRoundBody {
  @IsInt()
  @Min(1)
  @Max(5)
  stars!: number;

  @IsOptional()
  @IsString()
  // Trim BEFORE the length check: a 500-char comment with a trailing space is not
  // a 501-char comment, and rejecting it would be indefensible to the resident.
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MaxLength(MAX_RATING_COMMENT)
  comment?: string;
}

/** Upper bound on a negotiated per-unit final price (integer rupees). */
export const MAX_FINAL_PRICE = 1_000_000;

/** `POST /admin/rounds/:id/assign` (FEAT-005): vendor + negotiated per-unit price. */
export class AssignRoundDto implements AssignRoundBody {
  @IsString()
  @IsNotEmpty()
  vendorId!: string;

  @IsInt()
  @Min(1)
  @Max(MAX_FINAL_PRICE)
  finalPrice!: number;

  /** FEAT-056 (ADR-0066): left out = the vendor's usual commission; null = none for this job. */
  @IsOptional()
  @IsCommissionBps()
  commissionBps?: number | null;
}

/** Upper bound on a settled commission (integer rupees): a sanity limit that fits the column. */
export const MAX_COMMISSION_SETTLED = 1_000_000_000;

/**
 * `PATCH /admin/rounds/:id/commission` (FEAT-056): the rate, the settled amount, or both; at least
 * one (checked in the service). Null clears. "Settled" is money received, so it is at least ₹1;
 * null, not 0, means not settled.
 */
export class UpdateCommissionDto implements UpdateCommissionBody {
  @IsOptional()
  @IsCommissionBps()
  bps?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_COMMISSION_SETTLED)
  settled?: number | null;
}

const COMMISSION_GROUPS: readonly CommissionGroup[] = ['vendor', 'society'];

/** `GET /admin/reports/commission/by/:group` (FEAT-056). */
export class CommissionGroupParamDto {
  @IsIn(COMMISSION_GROUPS, { message: `group must be one of: ${COMMISSION_GROUPS.join(', ')}.` })
  group!: CommissionGroup;
}

/** `PUT /admin/rounds/:roundId/participants/:participantId/payment` (FEAT-005). */
export class SetPaymentDto implements SetPaymentBody {
  @IsBoolean()
  collected!: boolean;
}
