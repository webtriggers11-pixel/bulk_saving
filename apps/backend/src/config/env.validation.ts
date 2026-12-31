import { plainToInstance, Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsIP, IsNotEmpty, IsOptional, IsString, Matches, Max, Min, MinLength, ValidateIf, validateSync } from 'class-validator';

/** Minimum length for any signing/hashing secret. */
const SECRET_MIN_LENGTH = 16;

/**
 * Schema for the required runtime environment. Validated once at boot via
 * `ConfigModule.forRoot({ validate })` so the app FAILS FAST with a clear error
 * if a secret is missing/too short — it can never boot on a default secret.
 */
export class EnvironmentVariables {
  @IsString()
  @IsNotEmpty()
  DATABASE_URL!: string;

  @IsString()
  @IsNotEmpty()
  REDIS_HOST!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  REDIS_PORT!: number;

  @IsString()
  @MinLength(SECRET_MIN_LENGTH, {
    message: `JWT_ACCESS_SECRET must be at least ${SECRET_MIN_LENGTH} characters.`,
  })
  JWT_ACCESS_SECRET!: string;

  @IsString()
  @MinLength(SECRET_MIN_LENGTH, {
    message: `JWT_REFRESH_SECRET must be at least ${SECRET_MIN_LENGTH} characters.`,
  })
  JWT_REFRESH_SECRET!: string;

  @IsString()
  @MinLength(SECRET_MIN_LENGTH, {
    message: `OTP_HASH_SECRET must be at least ${SECRET_MIN_LENGTH} characters.`,
  })
  OTP_HASH_SECRET!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  JWT_ACCESS_TTL_SECONDS?: number;

  /**
   * Refresh-token lifetime in seconds. Unset **or `0`** means sessions never expire —
   * ADR-0024 decision (1). A positive value restores an expiring refresh token.
   *
   * `@Min(0)`, not `@Min(1)`: `AuthService` reads `0` as lifetime, and the ADR tells
   * operators to write it. With `@Min(1)` following the documentation took the API
   * down at boot (V2 P1-3).
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  JWT_REFRESH_TTL_SECONDS?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT?: number;

  /**
   * Address the API listens on (ADR-0059). Unset/blank = this machine only; `0.0.0.0` = every address.
   * Trimmed first: `set LISTEN_HOST=0.0.0.0 && …` in Windows cmd keeps the trailing space (V2 P3).
   */
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @ValidateIf((env: EnvironmentVariables) => (env.LISTEN_HOST ?? '').trim() !== '')
  @IsIP(undefined, { message: 'LISTEN_HOST must be an IP address, e.g. 0.0.0.0 for every address (unset = this machine only).' })
  LISTEN_HOST?: string;

  @IsOptional()
  @IsString()
  OTP_DEV_LOG?: string;

  /** Daily OTP caps (FEAT-047, ADR-0055): per client address, per (door, phone), and server-wide. Defaults 20, 10 and 200. */
  @IsOptional()
  @Matches(/^[1-9]\d{0,6}$/, { message: 'OTP_CLIENT_DAILY_MAX must be a positive whole number.' })
  OTP_CLIENT_DAILY_MAX?: string;

  @IsOptional()
  @Matches(/^[1-9]\d{0,6}$/, { message: 'OTP_PHONE_DAILY_MAX must be a positive whole number.' })
  OTP_PHONE_DAILY_MAX?: string;

  @IsOptional()
  @Matches(/^[1-9]\d{0,6}$/, { message: 'OTP_DAILY_MAX must be a positive whole number.' })
  OTP_DAILY_MAX?: string;

  /** DEV ONLY (CHORE-026, ADR-0040): every OTP is this code when NODE_ENV=development. */
  @IsOptional()
  @IsString()
  OTP_DEV_FIXED_CODE?: string;

  /**
   * Comma-separated CORS allowlist (ADR-0014). Optional: unset in a dev/test
   * environment means "any localhost port"; unset anywhere else (production
   * included) means no cross-origin browser access at all.
   */
  @IsOptional()
  @IsString()
  CORS_ORIGINS?: string;

  /**
   * Optional, but when present it must be one of these: NODE_ENV decides the
   * CORS localhost fallback (ADR-0014), so a typo like 'prod' must abort the
   * boot loudly rather than quietly change a security control.
   */
  @IsOptional()
  @IsIn(['development', 'test', 'production'])
  NODE_ENV?: string;

  /**
   * Web push identity (FEAT-020, ADR-0032). All three or none: without them push is
   * switched off (subscribing answers PUSH_DISABLED). Required in production.
   * Generate with `npx web-push generate-vapid-keys`; SUBJECT is a `mailto:` or https URL.
   */
  // base64url of a P-256 public key (65 bytes → 87 chars) and private key (32 → 43): a
  // placeholder like `__GENERATE__` fails here with a clear message instead of crashing
  // inside web-push at boot (V2 P3).
  @IsOptional()
  @Matches(/^[A-Za-z0-9_-]{87}$/, { message: 'VAPID_PUBLIC_KEY must be the 87-character base64url public key.' })
  VAPID_PUBLIC_KEY?: string;

  @IsOptional()
  @Matches(/^[A-Za-z0-9_-]{43}$/, { message: 'VAPID_PRIVATE_KEY must be the 43-character base64url private key.' })
  VAPID_PRIVATE_KEY?: string;

  @IsOptional()
  @Matches(/^(mailto:|https:\/\/)/, { message: 'VAPID_SUBJECT must be a mailto: or https:// URL.' })
  VAPID_SUBJECT?: string;

  /** Push worker tuning (ADR-0032): parallel sends per process, and a cross-worker ceiling. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  PUSH_CONCURRENCY?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  PUSH_RATE_PER_SECOND?: number;

  /**
   * Sign in with WhatsApp (FEAT-027, ADR-0038) — the Cloud API. All five or none: a partial
   * set refuses to boot (`assertWhatsAppConfigComplete`), in every environment. None set +
   * the dev echo on = stub mode (the dev simulator plays WhatsApp); none set otherwise = off.
   */
  @IsOptional()
  @Matches(/^\d{5,32}$/, { message: 'WHATSAPP_PHONE_NUMBER_ID must be the numeric phone-number id from the Meta app.' })
  WHATSAPP_PHONE_NUMBER_ID?: string;

  @IsOptional()
  @IsString()
  @MinLength(SECRET_MIN_LENGTH, { message: `WHATSAPP_ACCESS_TOKEN must be at least ${SECRET_MIN_LENGTH} characters.` })
  WHATSAPP_ACCESS_TOKEN?: string;

  @IsOptional()
  @IsString()
  @MinLength(SECRET_MIN_LENGTH, { message: `WHATSAPP_APP_SECRET must be at least ${SECRET_MIN_LENGTH} characters.` })
  WHATSAPP_APP_SECRET?: string;

  @IsOptional()
  @IsString()
  @MinLength(SECRET_MIN_LENGTH, { message: `WHATSAPP_VERIFY_TOKEN must be at least ${SECRET_MIN_LENGTH} characters.` })
  WHATSAPP_VERIFY_TOKEN?: string;

  /** The business number people message, as digits with the country code and no `+` (`wa.me/<this>`). */
  @IsOptional()
  @Matches(/^[1-9]\d{6,14}$/, { message: 'WHATSAPP_BUSINESS_NUMBER must be digits with the country code and no +, e.g. 919876543210.' })
  WHATSAPP_BUSINESS_NUMBER?: string;

  /** `off` turns WhatsApp sign-in off whatever else is set (FEAT-046). Unset or blank = decided by the variables below. */
  @IsOptional()
  @IsIn(['off', ''], { message: "WHATSAPP_LOGIN may only be 'off' (or unset/blank)." })
  WHATSAPP_LOGIN?: string;

  /** `off` stops every non-OTP SMS (round updates etc.); OTP SMS still goes (FEAT-049). Unset/blank = on. */
  @IsOptional()
  @IsIn(['off', ''], { message: "SMS_NOTIFICATIONS may only be 'off' (or unset/blank)." })
  SMS_NOTIFICATIONS?: string;

  /**
   * Real SMS through the TextBee gateway (FEAT-046, ADR-0054). Key + device id together or
   * neither (`assertTextbeeConfigComplete`); neither = the stub SMS channel.
   */
  @ValidateIf((env: EnvironmentVariables) => (env.TEXTBEE_API_KEY ?? '').trim() !== '')
  @IsString()
  @MinLength(SECRET_MIN_LENGTH, { message: `TEXTBEE_API_KEY must be at least ${SECRET_MIN_LENGTH} characters.` })
  TEXTBEE_API_KEY?: string;

  @ValidateIf((env: EnvironmentVariables) => (env.TEXTBEE_DEVICE_ID ?? '').trim() !== '')
  @Matches(/^[A-Za-z0-9]{8,64}$/, { message: 'TEXTBEE_DEVICE_ID must be the device id from the TextBee dashboard.' })
  TEXTBEE_DEVICE_ID?: string;

  /** Which SIM on the gateway phone sends (TextBee `simSlotIndex`); unset = the phone's default. */
  @ValidateIf((env: EnvironmentVariables) => (env.TEXTBEE_SIM_SLOT ?? '').trim() !== '')
  @Matches(/^[0-3]$/, { message: 'TEXTBEE_SIM_SLOT must be a SIM slot index from 0 to 3.' })
  TEXTBEE_SIM_SLOT?: string;

  @ValidateIf((env: EnvironmentVariables) => (env.TEXTBEE_BASE_URL ?? '').trim() !== '')
  @Matches(/^https:\/\/\S+$/, { message: 'TEXTBEE_BASE_URL must be an https:// URL.' })
  TEXTBEE_BASE_URL?: string;

  /** Graph API version for the Cloud API calls; defaults to the version the ADR was checked against. */
  @IsOptional()
  @Matches(/^v\d{1,3}\.\d{1,2}$/, { message: 'WHATSAPP_GRAPH_VERSION must look like v26.0.' })
  WHATSAPP_GRAPH_VERSION?: string;
}

/**
 * ConfigModule `validate` hook. Coerces + validates the raw env and throws on
 * any violation so startup aborts before serving a single request.
 */
export function validateEnv(config: Record<string, unknown>): EnvironmentVariables {
  const validated = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: false,
  });
  const errors = validateSync(validated, {
    skipMissingProperties: false,
    forbidUnknownValues: false,
  });
  if (errors.length > 0) {
    const details = errors
      .map((e) => Object.values(e.constraints ?? { unknown: `${e.property} is invalid` }).join(', '))
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  assertWhatsAppConfigComplete(validated);
  assertTextbeeConfigComplete(validated);
  assertProductionSafe(validated);
  return validated;
}

/** The variables the Cloud API mode needs — together (FEAT-027, ADR-0038). */
export const WHATSAPP_ENV_KEYS = [
  'WHATSAPP_PHONE_NUMBER_ID',
  'WHATSAPP_ACCESS_TOKEN',
  'WHATSAPP_APP_SECRET',
  'WHATSAPP_VERIFY_TOKEN',
  'WHATSAPP_BUSINESS_NUMBER',
] as const;

/**
 * All five or none, in EVERY environment. A webhook secret without a token (or the other way
 * round) would be a sign-in method that half works: the button shows, the start succeeds and
 * the reply never comes — a failure a resident experiences and nobody is told about.
 */
export function assertWhatsAppConfigComplete(env: Pick<EnvironmentVariables, (typeof WHATSAPP_ENV_KEYS)[number]>): void {
  const present = WHATSAPP_ENV_KEYS.filter((key) => (env[key] ?? '').trim().length > 0);
  if (present.length > 0 && present.length < WHATSAPP_ENV_KEYS.length) {
    const missing = WHATSAPP_ENV_KEYS.filter((key) => !present.includes(key));
    throw new Error(`Invalid environment configuration: WhatsApp sign-in needs all of ${WHATSAPP_ENV_KEYS.join(', ')} — missing ${missing.join(', ')}`);
  }
}

/** The variables the TextBee channel needs — together (FEAT-046). */
export const TEXTBEE_ENV_KEYS = ['TEXTBEE_API_KEY', 'TEXTBEE_DEVICE_ID'] as const;

/** Key without a device (or the other way round) would silently fall back to the stub: refuse. */
export function assertTextbeeConfigComplete(env: Pick<EnvironmentVariables, (typeof TEXTBEE_ENV_KEYS)[number]>): void {
  const present = TEXTBEE_ENV_KEYS.filter((key) => (env[key] ?? '').trim().length > 0);
  if (present.length === 1) {
    const missing = TEXTBEE_ENV_KEYS.filter((key) => !present.includes(key));
    throw new Error(`Invalid environment configuration: TextBee SMS needs both ${TEXTBEE_ENV_KEYS.join(' and ')} — missing ${missing.join(', ')}`);
  }
}

/** Secrets shipped in `.env.example`. Never acceptable in production. */
const EXAMPLE_SECRETS = [
  'change-me',
  'change-me-access-secret',
  'change-me-refresh-secret',
  'change-me-otp-hash-secret',
  'test-access-secret-0123456789',
  'test-refresh-secret-0123456789',
  'test-otp-hash-secret-0123456789',
];

/**
 * Extra rules that apply ONLY in production (CHORE-007, ADR-0020).
 *
 * Every failure mode here is silent by nature, which is why the app refuses to boot
 * rather than warning:
 *  - missing `CORS_ORIGINS` looks like a frontend bug, not a config error (ADR-0014
 *    already fails closed, so the API would simply reject every browser call);
 *  - `OTP_DEV_LOG=true` looks like nothing at all while leaking one-time passcodes
 *    into the logs;
 *  - an example secret looks completely normal until someone forges a token with a
 *    value that is published in this repository.
 */
export function assertProductionSafe(env: EnvironmentVariables): void {
  if (env.NODE_ENV !== 'production') {
    return;
  }
  const problems: string[] = [];

  if (!env.CORS_ORIGINS || env.CORS_ORIGINS.trim().length === 0) {
    problems.push(
      'CORS_ORIGINS must list the exact browser origins allowed to call this API (unset means no browser can use it)',
    );
  }
  // FEAT-020 (ADR-0032): residents opt in to push expecting it to work; a missing key is
  // silent (every subscribe answers PUSH_DISABLED), so production refuses to boot without it.
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY || !env.VAPID_SUBJECT) {
    problems.push('VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT must all be set — web push needs them');
  }
  if (env.OTP_DEV_LOG === 'true') {
    problems.push('OTP_DEV_LOG must not be enabled in production — it exposes one-time passcodes');
  }
  if (env.OTP_DEV_FIXED_CODE !== undefined && env.OTP_DEV_FIXED_CODE.trim() !== '') {
    problems.push('OTP_DEV_FIXED_CODE must not be set in production — it makes every one-time passcode the same');
  }
  for (const [name, value] of [
    ['JWT_ACCESS_SECRET', env.JWT_ACCESS_SECRET],
    ['JWT_REFRESH_SECRET', env.JWT_REFRESH_SECRET],
    ['OTP_HASH_SECRET', env.OTP_HASH_SECRET],
  ] as const) {
    if (EXAMPLE_SECRETS.some((example) => value === example || value.startsWith('change-me'))) {
      problems.push(`${name} is still an example value from the repository — generate a real secret`);
    }
  }

  if (problems.length > 0) {
    throw new Error(
      `Refusing to start in production with an unsafe configuration:\n  - ${problems.join('\n  - ')}`,
    );
  }
}
