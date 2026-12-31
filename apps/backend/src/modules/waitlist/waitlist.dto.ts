import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, Equals, IsArray, IsBoolean, IsInt, IsOptional, IsString, Length, Matches, Max, Min } from 'class-validator';
import {
  MAX_SEARCH,
  PAGE_LIMIT_MAX,
  WAITLIST_MAX_SERVICES,
  normalisePhone,
  type AdminWaitlistQuery,
  type JoinWaitlistBody,
  type PageQuery,
} from '@bulk/shared';
import { PageQueryDto } from '../../common/pagination';
import { INDIAN_MOBILE } from '../societies/societies.dto';

/**
 * One line of text: runs of spaces and line breaks become one space. So do control characters and
 * halves of a surrogate pair: Postgres cannot store NUL or a lone half, and would answer with a 500.
 */
const oneLine = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.replace(/[\s\p{Cc}\p{Cs}]+/gu, ' ').trim() : value;

/** Canonical `+91…` when it is a phone number; otherwise as typed, for the pattern to refuse. */
const toPhone = ({ value }: { value: unknown }): unknown => (typeof value === 'string' ? (normalisePhone(value) ?? value) : value);

/** At least one letter or digit, in any script: "---" is not a name. */
const HAS_TEXT = /[\p{L}\p{N}]/u;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** `POST /waitlist` (FEAT-057, ADR-0067). */
export class JoinWaitlistDto implements JoinWaitlistBody {
  @Transform(oneLine)
  @IsString()
  @Length(1, 80)
  @Matches(HAS_TEXT, { message: 'name must have a letter in it' })
  name!: string;

  @Transform(toPhone)
  @IsString()
  @Matches(INDIAN_MOBILE, { message: 'phone must be a 10-digit Indian mobile number' })
  phone!: string;

  @Transform(oneLine)
  @IsString()
  @Length(2, 80)
  @Matches(HAS_TEXT, { message: 'society must have a letter or number in it' })
  society!: string;

  @Transform(oneLine)
  @IsString()
  @Length(2, 60)
  @Matches(HAS_TEXT, { message: 'city must have a letter in it' })
  city!: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(WAITLIST_MAX_SERVICES)
  @IsString({ each: true })
  @Length(1, 60, { each: true })
  @Matches(SLUG, { each: true, message: 'services must be service slugs' })
  services?: string[];

  @IsOptional()
  @IsBoolean()
  committee?: boolean;

  @Equals(true, { message: 'consent is required' })
  consent!: boolean;

  @IsOptional()
  @IsString()
  @Length(1, 30)
  @Matches(SLUG, { message: 'from must be a short slug' })
  from?: string;
}

/** `GET /admin/waitlist`. */
export class AdminWaitlistQueryDto extends PageQueryDto implements AdminWaitlistQuery {
  @IsOptional()
  @IsString()
  @Length(0, MAX_SEARCH)
  q?: string;

  @IsOptional()
  @IsString()
  @Length(1, 200)
  society?: string;
}

/**
 * `GET /admin/waitlist/societies`. Not a `PageQueryDto`: the cursor is a society key, which can
 * be longer than the ids every other list uses.
 */
export class WaitlistSocietiesQueryDto implements PageQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(PAGE_LIMIT_MAX)
  limit?: number;

  @IsOptional()
  @IsString()
  @Length(1, 200)
  cursor?: string;
}
