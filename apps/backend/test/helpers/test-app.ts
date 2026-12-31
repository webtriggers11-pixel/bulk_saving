import { randomBytes, randomInt } from 'node:crypto';
import { getQueueToken } from '@nestjs/bullmq';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Queue } from 'bullmq';
import { AppModule } from '../../src/app.module';
import { APP_OPTIONS, configureApp } from '../../src/bootstrap';
import { Clock } from '../../src/common/clock';
import { istDay, istInstant } from '../../src/common/ist';
import { NOTIFICATION_CHANNEL, type NotificationChannel } from '../../src/modules/notifications/notification-channel';
import { QUIET_FROM_HOUR, quietUntil } from '../../src/modules/notifications/notification-delivery';
import { PUSH_SENDER, type PushSender, type PushTarget } from '../../src/modules/push/push-sender';
import { PUSH_QUEUE, type PushJobData } from '../../src/modules/push/push.service';
import { WHATSAPP_SENDER, type WaButton, type WhatsAppSender } from '../../src/modules/whatsapp/whatsapp-sender';
import type { WhatsAppLoginMode } from '../../src/modules/whatsapp/whatsapp.config';

/**
 * A notification channel that records what was "delivered" — the ONLY test hook
 * for the code. `sends` / `lastCode` / `lastPhone` cover OTPs (FEAT-001);
 * `messages` records the FEAT-006 lifecycle sends, and `failSends` makes the
 * provider throw so the outbox's retry/FAILED path can be exercised.
 */
export class CapturingChannel implements NotificationChannel {
  public lastCode: string | null = null;
  public lastPhone: string | null = null;
  public sends = 0;
  public messages: Array<{ to: string; body: string }> = [];
  /** Every OTP sent, in order — so a test can wait for ITS phone's code (BUG-013). */
  public otps: Array<{ phone: string; code: string }> = [];
  public failSends = false;

  async sendOtp(phone: string, code: string): Promise<void> {
    this.sends += 1;
    this.lastPhone = phone;
    this.lastCode = code;
    this.otps.push({ phone, code });
  }

  async send(to: string, message: string): Promise<void> {
    if (this.failSends) {
      throw new Error('provider unavailable');
    }
    this.messages.push({ to, body: message });
  }

  /** Every lifecycle message delivered to one phone number. */
  messagesTo(phone: string): string[] {
    return this.messages.filter((m) => m.to === phone).map((m) => m.body);
  }
}

/**
 * FEAT-052: the hour of day, for the suite. The real time by day; in quiet hours the last minute
 * before they began, so a suite run at night behaves like one run at noon. (Behind the real time,
 * never ahead of it: a deadline a spec sets an hour from now stays in the future.) A spec about
 * the time of day calls {@link set}; use a date in the FUTURE, since BullMQ and the database
 * keep the real time and a held job due in the past would run at once.
 */
export class TestClock extends Clock {
  private at: Date | null = null;

  set(at: Date): void {
    this.at = at;
  }

  reset(): void {
    this.at = null;
  }

  override now(): Date {
    if (this.at) return this.at;
    const real = new Date();
    const morning = quietUntil(real);
    return morning ? new Date(istInstant(istDay(morning) - 1, QUIET_FROM_HOUR).getTime() - 60_000) : real;
  }
}

/**
 * Boots the full Nest app (real DB + Redis) with the standard envelope wiring,
 * overriding the SMS channel with a capturing fake so tests can recover the OTP
 * WITHOUT it ever appearing in an API response.
 */
export async function createTestApp(
  channel: CapturingChannel,
  pushSender: PushSender = new CapturingPushSender(),
  waSender: WhatsAppSender = new CapturingWhatsAppSender('off'),
  clock: Clock = new TestClock(),
): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(NOTIFICATION_CHANNEL)
    .useValue(channel)
    .overrideProvider(PUSH_SENDER)
    .useValue(pushSender)
    .overrideProvider(WHATSAPP_SENDER)
    .useValue(waSender)
    .overrideProvider(Clock)
    .useValue(clock)
    .compile();

  const app = moduleRef.createNestApplication(APP_OPTIONS);
  configureApp(app);
  // BUG-014 probe (test-only): an intermittent 404 on a route that exists has hit two
  // gate runs. Record the method, path and the body actually sent, so the next one
  // arrives with evidence instead of a bare status.
  app.use((req: { method: string; originalUrl: string }, res: { statusCode: number; on: (e: string, f: () => void) => void }, next: () => void) => {
    res.on('finish', () => {
      if (res.statusCode === 404) {
        process.stderr.write(`[BUG-014 probe] 404 for ${req.method} ${req.originalUrl}\n`);
      }
    });
    next();
  });
  await app.init();
  return app;
}

/**
 * FEAT-020: a push sender that records what it would have sent. Enabled, so the push
 * pipeline runs end to end; `failWith` makes the next sends throw (e.g. a PushGoneError).
 */
export class CapturingPushSender implements PushSender {
  readonly enabled = true;
  readonly publicKey = 'BTestVapidPublicKey';
  public sent: Array<{ endpoint: string; payload: Record<string, unknown> }> = [];
  public failWith: Error | null = null;

  async send(target: PushTarget, payload: string): Promise<void> {
    if (this.failWith) throw this.failWith;
    this.sent.push({ endpoint: target.endpoint, payload: JSON.parse(payload) });
  }

  to(endpoint: string): Array<Record<string, unknown>> {
    return this.sent.filter((s) => s.endpoint === endpoint).map((s) => s.payload);
  }
}

/**
 * Wait until every push queued for these messages has been handled. A message is marked SENT once
 * its pushes are QUEUED, so "no row is pending" alone says nothing about what a device has had.
 * Nor does a fixed pause, which is too short on a busy machine.
 */
export async function pushesHandled(app: INestApplication, notificationIds: string[], ms = 8_000): Promise<void> {
  const queue = app.get<Queue<PushJobData>>(getQueueToken(PUSH_QUEUE), { strict: false });
  const ours = new Set(notificationIds);
  const until = Date.now() + ms;
  for (;;) {
    const jobs = await queue.getJobs(['waiting', 'prioritized', 'active', 'delayed']);
    const left = jobs.filter((job) => job && ours.has(job.data.notificationId)).length;
    if (left === 0) return;
    if (Date.now() > until) throw new Error(`${left} push(es) still not handled after ${ms} ms`);
    await new Promise((r) => setTimeout(r, 50));
  }
}

/**
 * FEAT-027: a WhatsApp sender that records what the business "replied". `mode` decides
 * whether the sign-in method is offered at all; the suite default is 'off' (like production
 * without a Meta app), and the WhatsApp suite passes 'cloud'.
 */
export class CapturingWhatsAppSender implements WhatsAppSender {
  public sent: Array<{ to: string; body: string; buttons: WaButton[] }> = [];
  public failNext: Error | null = null;
  readonly businessNumber: string | null;

  constructor(readonly mode: WhatsAppLoginMode) {
    this.businessNumber = mode === 'off' ? null : '919876543210';
  }

  async sendButtons(to: string, body: string, buttons: WaButton[]): Promise<void> {
    this.record(to, body, buttons);
  }

  async sendText(to: string, body: string): Promise<void> {
    this.record(to, body, []);
  }

  private record(to: string, body: string, buttons: WaButton[]): void {
    if (this.failNext) {
      const err = this.failNext;
      this.failNext = null;
      throw err;
    }
    this.sent.push({ to, body, buttons });
  }

  to(phone: string): Array<{ body: string; buttons: WaButton[] }> {
    return this.sent.filter((s) => s.to === phone).map(({ body, buttons }) => ({ body, buttons }));
  }
}

/** Random 8-char uppercase alphanumeric invite code (matches the spec format). */
export function randomInviteCode(): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const bytes = randomBytes(8);
  let out = '';
  for (let i = 0; i < 8; i += 1) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

/** Random E.164-ish phone (digits only) unique per test run. */
export function randomPhone(): string {
  const digits = randomInt(0, 100_000_000).toString().padStart(8, '0');
  return `+9198${digits}`;
}
