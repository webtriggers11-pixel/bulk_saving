import { getQueueToken } from '@nestjs/bullmq';
import { INestApplication } from '@nestjs/common';
import {
  type Notification,
  NotificationStatus,
  NotificationType,
  type Resident,
  type Society,
} from '@prisma/client';
import { DelayedError, type Job, type Queue } from 'bullmq';
import { istDay, istInstant } from '../src/common/ist';
import { NotificationDispatchProcessor } from '../src/modules/notifications/notification-dispatch.processor';
import { NotificationDispatchReconciler } from '../src/modules/notifications/notification-dispatch.reconciler';
import {
  NOTIFICATION_SEND_ATTEMPTS,
  NOTIFICATIONS_QUEUE,
  type NotificationJobData,
  NotificationsService,
} from '../src/modules/notifications/notifications.service';
import { ROUND_CLOSING_QUEUE } from '../src/modules/rounds/round-closing.scheduler';
import { ROUND_REMINDER_QUEUE, reminderJobId } from '../src/modules/rounds/round-reminder.scheduler';
import { RoundsAdminService } from '../src/modules/rounds/rounds-admin.service';
import { RoundsService } from '../src/modules/rounds/rounds.service';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  CapturingChannel,
  CapturingPushSender,
  createTestApp,
  pushesHandled,
  randomInviteCode,
  randomPhone,
  TestClock,
} from './helpers/test-app';

/**
 * FEAT-052 (ADR-0062), against real Postgres + Redis and the real workers: opening a round tells
 * the rest of the society, by push and never by SMS; what is staged at night is held until 10:00
 * IST; and what is no longer true by then is not delivered.
 */
describe('Round announcements and quiet hours (FEAT-052)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let rounds: RoundsService;
  let adminRounds: RoundsAdminService;
  let notifications: NotificationsService;
  let queue: Queue<NotificationJobData>;
  const clock = new TestClock();
  const sms = new CapturingChannel();
  const push = new CapturingPushSender();

  let society: Society;
  let other: Society;
  let alice: Resident; // asks for the service, so she is seated in the round
  let bob: Resident; // the ordinary neighbour
  let carol: Resident; // turned group-buy reminders off
  let gone: Resident; // switched-off account
  let admin: Resident; // an admin who belongs to the society
  let outsider: Resident;
  const serviceIds: string[] = [];
  const suffix = randomInviteCode().toLowerCase();

  // In the future, so that BullMQ (which keeps the real time) does not run a held job by itself.
  const today = istDay(new Date());
  const NIGHT = istInstant(today + 2, 22);
  const MORNING = istInstant(today + 3, 10);
  const NEXT_WEEK = istInstant(today + 9, 18);

  const endpointOf = (resident: Resident): string => `https://fcm.googleapis.com/fcm/send/${resident.id}`;
  const pushesTo = (resident: Resident) => push.to(endpointOf(resident));

  async function waitFor<T>(read: () => Promise<T>, ok: (v: T) => boolean, ms = 8_000): Promise<T> {
    const until = Date.now() + ms;
    for (;;) {
      const value = await read();
      if (ok(value) || Date.now() > until) return value;
      await new Promise((r) => setTimeout(r, 50));
    }
  }

  const rowsOf = (roundId: string, type?: NotificationType): Promise<Notification[]> =>
    prisma.notification.findMany({ where: { roundId, ...(type ? { type } : {}) }, orderBy: { createdAt: 'asc' } });

  const rowFor = (roundId: string, resident: Resident, type: NotificationType): Promise<Notification> =>
    prisma.notification.findFirstOrThrow({ where: { roundId, residentId: resident.id, type } });

  /** Wait until every message of the round has been handled, and any push it queued has gone. */
  async function settled(roundId: string): Promise<void> {
    const pending = await waitFor(
      () => prisma.notification.count({ where: { roundId, status: NotificationStatus.PENDING } }),
      (n) => n === 0,
    );
    expect(pending).toBe(0);
    await pushesHandled(app, (await rowsOf(roundId)).map((n) => n.id));
  }

  /** 10:00 has come: run the round's held jobs. */
  async function morning(roundId: string): Promise<void> {
    clock.set(MORNING);
    for (const { id } of await rowsOf(roundId)) {
      const job = await queue.getJob(id);
      if (job && (await job.getState()) === 'delayed') await job.promote();
    }
    await settled(roundId);
  }

  /** Open a round on a fresh service, which `askers` have asked for. */
  async function open(deadline: Date, askers: Resident[] = []): Promise<string> {
    const service = await prisma.service.create({
      data: {
        name: `Announce ${serviceIds.length}`,
        slug: `announce-${serviceIds.length}-${suffix}`,
        description: 'x',
        category: 'Home Care',
        active: true,
      },
    });
    serviceIds.push(service.id);
    await prisma.serviceOffering.create({ data: { societyId: society.id, serviceId: service.id, enabled: true } });
    await prisma.serviceAsk.createMany({
      data: askers.map((r) => ({ residentId: r.id, societyId: society.id, serviceId: service.id })),
    });
    const round = await adminRounds.createRound(
      {
        societyId: society.id,
        serviceId: service.id,
        deadline: deadline.toISOString(),
        tiers: [
          { threshold: 5, price: 900 },
          { threshold: 10, price: 700 },
        ],
      },
      admin.id,
    );
    return round.id;
  }

  beforeAll(async () => {
    app = await createTestApp(sms, push, undefined, clock);
    prisma = app.get(PrismaService);
    rounds = app.get(RoundsService);
    adminRounds = app.get(RoundsAdminService);
    notifications = app.get(NotificationsService);
    queue = app.get<Queue<NotificationJobData>>(getQueueToken(NOTIFICATIONS_QUEUE));
    society = await prisma.society.create({ data: { name: 'Announce Society', city: 'Pune', inviteCode: randomInviteCode() } });
    other = await prisma.society.create({ data: { name: 'Announce Other', city: 'Pune', inviteCode: randomInviteCode() } });
    const mk = async (societyId: string, name: string, over: Partial<Pick<Resident, 'active' | 'role' | 'roundReminders'>> = {}) => {
      const resident = await prisma.resident.create({
        data: { societyId, phone: randomPhone(), name, verifiedAt: new Date(), ...over },
      });
      await prisma.pushSubscription.create({
        data: { residentId: resident.id, societyId, endpoint: endpointOf(resident), p256dh: 'BKey', auth: 'auth' },
      });
      return resident;
    };
    alice = await mk(society.id, 'Alice');
    bob = await mk(society.id, 'Bob');
    carol = await mk(society.id, 'Carol', { roundReminders: false });
    gone = await mk(society.id, 'Gone', { active: false });
    admin = await mk(society.id, 'Admin', { role: 'SUPER_ADMIN' });
    outsider = await mk(other.id, 'Outsider');
  });

  afterEach(() => {
    clock.reset();
    sms.messages = [];
    push.sent = [];
  });

  afterAll(async () => {
    const closing = app.get<Queue>(getQueueToken(ROUND_CLOSING_QUEUE));
    const reminders = app.get<Queue>(getQueueToken(ROUND_REMINDER_QUEUE));
    const mine = await prisma.round.findMany({ where: { societyId: society.id }, select: { id: true } });
    for (const { id } of mine) {
      await (await closing.getJob(id))?.remove();
      await (await reminders.getJob(reminderJobId(id)))?.remove();
      for (const row of await rowsOf(id)) await (await queue.getJob(row.id))?.remove();
    }
    await prisma.society.deleteMany({ where: { id: { in: [society.id, other.id] } } });
    await prisma.service.deleteMany({ where: { id: { in: serviceIds } } });
    await app.close();
  });

  it('tells every active resident who is not in the round, and nobody else (AC1)', async () => {
    const id = await open(NEXT_WEEK, [alice]);

    const announced = await rowsOf(id, NotificationType.ROUND_OPENED);
    expect(announced.map((n) => n.residentId).sort()).toEqual([bob.id, carol.id].sort());
    expect(announced.map((n) => n.dedupeKey)).toContain(`ROUND_OPENED:${id}:${bob.id}`);
    // The cheapest tier, not the first one.
    expect(announced[0].body).toContain('as low as ₹700');
    // The asker is in the round and has her own message; the others hear nothing at all.
    const told = await rowsOf(id);
    expect(told.filter((n) => n.residentId === alice.id).map((n) => n.type)).toEqual([NotificationType.SERVICE_ASK_OPENED]);
    for (const silent of [gone, admin, outsider]) {
      expect(told.filter((n) => n.residentId === silent.id)).toHaveLength(0);
    }

    await settled(id);
    expect(pushesTo(bob)).toEqual([expect.objectContaining({ title: 'New group buy 🛒', url: `/rounds?join=${id}` })]);
  });

  it('an announcement is never an SMS, though SMS is on for other messages (AC9)', async () => {
    const id = await open(NEXT_WEEK, [alice]);
    await settled(id);
    expect(sms.messagesTo(alice.phone)).toHaveLength(1);
    expect(sms.messagesTo(bob.phone)).toEqual([]);
    expect(await rowFor(id, bob, NotificationType.ROUND_OPENED)).toMatchObject({ status: 'SENT', lastError: null });
  });

  it('with reminders off it shows in the app but is not pushed; other messages still are (AC7)', async () => {
    const id = await open(NEXT_WEEK);
    await settled(id);
    expect(pushesTo(carol)).toEqual([]);
    const row = await rowFor(id, carol, NotificationType.ROUND_OPENED);
    expect(row).toMatchObject({ status: 'SENT', sentAt: null, pushQueuedAt: null });
    expect(row.lastError).toMatch(/turned group-buy reminders off/);

    await rounds.join(id, society.id, carol.id, 1);
    await settled(id);
    expect(pushesTo(carol)).toEqual([expect.objectContaining({ title: "You're in ✓" })]);
  });

  it('a reopened round is announced again; a standing pledge hears "open again" instead', async () => {
    const id = await open(NEXT_WEEK, [alice]);
    await settled(id);
    await adminRounds.cancel(id, admin.id, 'Vendor unavailable');
    await adminRounds.reopen(id, NEXT_WEEK.toISOString(), admin.id);
    await settled(id);

    const announced = await rowsOf(id, NotificationType.ROUND_OPENED);
    expect(announced.filter((n) => n.residentId === bob.id).map((n) => n.dedupeKey)).toEqual([
      `ROUND_OPENED:${id}:${bob.id}`,
      `ROUND_OPENED:${id}:${bob.id}:c1`,
    ]);
    expect(announced.some((n) => n.residentId === alice.id)).toBe(false);
    expect((await rowsOf(id, NotificationType.ROUND_REOPENED)).map((n) => n.residentId)).toEqual([alice.id]);
  });

  it('opened at night: staged at once, held until 10:00 IST, then delivered (AC2)', async () => {
    clock.set(NIGHT);
    const id = await open(NEXT_WEEK, [alice]);

    // In the app straight away, on nobody's phone.
    const held = await rowsOf(id);
    expect(held).toHaveLength(3);
    for (const row of held) {
      expect(row.status).toBe('PENDING');
      const job = await queue.getJob(row.id);
      expect(await job?.getState()).toBe('delayed');
      expect(job!.timestamp + job!.delay).toBe(MORNING.getTime());
    }
    await new Promise((r) => setTimeout(r, 300));
    expect(push.sent).toEqual([]);
    expect(sms.messages).toEqual([]);

    await morning(id);
    expect(pushesTo(bob)).toHaveLength(1);
    expect(sms.messagesTo(alice.phone)).toEqual([expect.stringContaining('You asked')]);
  });

  it('cancelled overnight: the invitation is not delivered, the cancellation is', async () => {
    clock.set(NIGHT);
    const id = await open(NEXT_WEEK, [alice]);
    await adminRounds.cancel(id, admin.id, 'Vendor unavailable');

    await morning(id);
    expect(pushesTo(bob)).toEqual([]);
    const row = await rowFor(id, bob, NotificationType.ROUND_OPENED);
    expect(row).toMatchObject({ status: 'SENT', sentAt: null, lastError: 'not delivered: the round is CANCELLED' });
    // Alice was in it: no "you're in" after the fact, only that it is off.
    expect(sms.messagesTo(alice.phone)).toEqual([expect.stringContaining('has been cancelled')]);
  });

  it('cancelled and reopened the same night: nobody hears "cancelled" about an open round', async () => {
    clock.set(NIGHT);
    const id = await open(NEXT_WEEK, [alice]);
    await adminRounds.cancel(id, admin.id, 'Wrong date');
    await adminRounds.reopen(id, NEXT_WEEK.toISOString(), admin.id);

    await morning(id);
    // One message each: not the first round of them with the old date as well (V2 P2).
    expect(sms.messagesTo(alice.phone)).toEqual([expect.stringContaining('open again')]);
    expect(pushesTo(bob)).toHaveLength(1);
    const [first, second] = (await rowsOf(id, NotificationType.ROUND_OPENED)).filter((n) => n.residentId === bob.id);
    expect(first).toMatchObject({ status: 'SENT', sentAt: null, lastError: 'not delivered: the round was reopened' });
    expect(second).toMatchObject({ status: 'SENT', lastError: null });
    expect(second.sentAt).not.toBeNull();
  });

  it('an asker who leaves the same night is not told "you’re in" in the morning (V2 P2)', async () => {
    clock.set(NIGHT);
    const id = await open(NEXT_WEEK, [alice]);
    await rounds.leave(id, society.id, alice.id);

    await morning(id);
    expect(sms.messagesTo(alice.phone)).toEqual([]);
    expect(pushesTo(alice)).toEqual([]);
    expect(await rowFor(id, alice, NotificationType.SERVICE_ASK_OPENED)).toMatchObject({
      status: 'SENT',
      sentAt: null,
      lastError: 'not delivered: the resident has left the round',
    });
  });

  it('an account switched off overnight is not invited in the morning', async () => {
    clock.set(NIGHT);
    const id = await open(NEXT_WEEK);
    await prisma.resident.update({ where: { id: bob.id }, data: { active: false } });
    try {
      await morning(id);
    } finally {
      await prisma.resident.update({ where: { id: bob.id }, data: { active: true } });
    }
    expect(pushesTo(bob)).toEqual([]);
    expect((await rowFor(id, bob, NotificationType.ROUND_OPENED)).lastError).toMatch(/switched off/);
  });

  it('nor is anyone in a society switched off overnight', async () => {
    clock.set(NIGHT);
    const id = await open(NEXT_WEEK);
    await prisma.society.update({ where: { id: society.id }, data: { active: false } });
    try {
      await morning(id);
    } finally {
      await prisma.society.update({ where: { id: society.id }, data: { active: true } });
    }
    expect(push.sent).toEqual([]);
    expect((await rowFor(id, bob, NotificationType.ROUND_OPENED)).lastError).toMatch(/switched off/);
  });

  it('closing before 10:00: those who are in hear at once, the rest see it in the app only', async () => {
    clock.set(NIGHT);
    const id = await open(istInstant(today + 3, 9), [alice]);
    await settled(id);

    expect(sms.messagesTo(alice.phone)).toEqual([expect.stringContaining('You asked')]);
    expect(pushesTo(alice)).toHaveLength(1);
    expect(pushesTo(bob)).toEqual([]);
    expect((await rowFor(id, bob, NotificationType.ROUND_OPENED)).lastError).toMatch(/closes before quiet hours end/);
  });

  it('a join at night is confirmed at once, and that resident is not invited in the morning', async () => {
    clock.set(NIGHT);
    const id = await open(NEXT_WEEK);
    await rounds.join(id, society.id, bob.id, 1);
    await waitFor(async () => sms.messagesTo(bob.phone).length, (n) => n > 0);
    expect(sms.messagesTo(bob.phone)).toEqual([expect.stringContaining("You're in")]);

    await morning(id);
    expect(pushesTo(bob)).toEqual([expect.objectContaining({ title: "You're in ✓" })]);
    expect((await rowFor(id, bob, NotificationType.ROUND_OPENED)).lastError).toMatch(/has joined/);
  });

  describe('without the dispatch that staged it', () => {
    /** A row whose job was never queued (Redis was down). */
    async function undispatched(): Promise<string> {
      const [id] = await prisma.$transaction((tx) =>
        notifications.stage(tx, [
          { residentId: bob.id, roundId: null, type: NotificationType.ROUND_CLOSED_MET, dedupeKey: `test:${randomInviteCode()}`, body: 'BulkSaving: held' },
        ]),
      );
      return id;
    }

    it('the boot reconciler holds it too, and leaves an already held job alone', async () => {
      clock.set(NIGHT);
      const id = await undispatched();
      const reconciler = app.get(NotificationDispatchReconciler);

      expect(await reconciler.reconcile([id])).toBe(1);
      const job = await queue.getJob(id);
      expect(await job?.getState()).toBe('delayed');
      expect(job!.timestamp + job!.delay).toBe(MORNING.getTime());

      expect(await reconciler.reconcile([id])).toBe(0);
      expect((await queue.getJob(id))?.timestamp).toBe(job!.timestamp);
      await job!.remove();
    });

    it('pages through every row that waits, each one once', async () => {
      const mine = [await undispatched(), await undispatched(), await undispatched()];
      const seen: string[] = [];
      let last: Awaited<ReturnType<NotificationsService['listPending']>>[number] | undefined;
      for (;;) {
        const [row] = await notifications.listPending(last, 1);
        if (!row) break;
        seen.push(row.id);
        last = row;
      }
      expect(seen.filter((id) => mine.includes(id)).sort()).toEqual([...mine].sort());
      await prisma.notification.deleteMany({ where: { id: { in: mine } } });
    });

    it('a message withdrawn while its send job is starting goes nowhere (V2 P3)', async () => {
      const id = await undispatched();
      const asRead = await notifications.findForSend(id); // the job has read it as PENDING…
      const read = jest.spyOn(notifications, 'findForSend').mockResolvedValueOnce(asRead);
      const withdrawn = { status: NotificationStatus.SENT, lastError: 'not delivered: the round was reopened' };
      await prisma.notification.update({ where: { id }, data: withdrawn }); // …and then a reopen withdraws it
      const job = { data: { notificationId: id }, opts: { attempts: NOTIFICATION_SEND_ATTEMPTS }, attemptsMade: 0 };

      expect(await app.get(NotificationDispatchProcessor).process(job as unknown as Job<NotificationJobData>)).toEqual({
        sent: false,
        reason: 'already-terminal',
      });
      read.mockRestore();
      expect(sms.messages).toEqual([]);
      expect(await prisma.notification.findUniqueOrThrow({ where: { id } })).toMatchObject({ ...withdrawn, sentAt: null, pushQueuedAt: null });
    });

    it('a send job that runs at night anyway goes back to waiting for 10:00', async () => {
      clock.set(NIGHT);
      const id = await undispatched();
      const moveToDelayed = jest.fn().mockResolvedValue(undefined);
      const job = { data: { notificationId: id }, opts: { attempts: NOTIFICATION_SEND_ATTEMPTS }, attemptsMade: 0, moveToDelayed };

      await expect(
        app.get(NotificationDispatchProcessor).process(job as unknown as Job<NotificationJobData>, 'token'),
      ).rejects.toBeInstanceOf(DelayedError);

      expect(moveToDelayed).toHaveBeenCalledWith(MORNING.getTime(), 'token');
      expect(await prisma.notification.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'PENDING', attempts: 0, pushQueuedAt: null });
      expect(sms.messages).toEqual([]);
    });
  });
});
