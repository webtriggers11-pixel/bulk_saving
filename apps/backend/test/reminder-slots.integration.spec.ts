import { getQueueToken } from '@nestjs/bullmq';
import { INestApplication } from '@nestjs/common';
import {
  type Notification,
  NotificationStatus,
  NotificationType,
  type Resident,
  type Round,
  RoundStatus,
  type Society,
} from '@prisma/client';
import type { Queue } from 'bullmq';
import { istDay, istInstant } from '../src/common/ist';
import { REMINDER_HOURS, slotAt } from '../src/modules/rounds/reminder-slot.rules';
import { ReminderSlotProcessor } from '../src/modules/rounds/reminder-slot.processor';
import {
  REMINDER_SCHEDULE,
  REMINDER_SCHEDULE_ID,
  REMINDER_SLOT_QUEUE,
  ReminderSlotScheduler,
} from '../src/modules/rounds/reminder-slot.scheduler';
import { ReminderSlotService } from '../src/modules/rounds/reminder-slot.service';
import { RoundNotificationsService } from '../src/modules/rounds/round-notifications.service';
import { ServiceDueReminderService } from '../src/modules/rounds/service-due-reminder.service';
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
 * The repeating reminder (FEAT-052, ADR-0062) against real Postgres + Redis: who is reminded, how
 * often, one message for all rounds, and never twice. The dates themselves are covered in
 * reminder-slot.rules.spec. Every run here names its societies: the suite shares the developer's
 * database, and an unlimited run would stage reminders for everyone in it.
 */
describe('Reminders to residents who have not joined (FEAT-052)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let reminders: ReminderSlotService;
  const clock = new TestClock();
  const sms = new CapturingChannel();
  const push = new CapturingPushSender();

  let society: Society;
  let other: Society;
  let alice: Resident;
  let bob: Resident;
  let outsider: Resident;
  const serviceIds: string[] = [];
  const suffix = randomInviteCode().toLowerCase();

  /** The day the rounds open: ahead of the real date, so nothing in the database is newer. */
  const DAY0 = istDay(new Date()) + 10;
  const at = (day: number, hour: number): Date => istInstant(DAY0 + day, hour);

  async function waitFor<T>(read: () => Promise<T>, ok: (v: T) => boolean, ms = 8_000): Promise<T> {
    const until = Date.now() + ms;
    for (;;) {
      const value = await read();
      if (ok(value) || Date.now() > until) return value;
      await new Promise((r) => setTimeout(r, 50));
    }
  }

  const inOurSocieties = () => ({ resident: { societyId: { in: [society.id, other.id] } } });

  const remindersTo = (resident: Resident): Promise<Notification[]> =>
    prisma.notification.findMany({
      where: { residentId: resident.id, type: NotificationType.ROUND_REMINDER },
      orderBy: { createdAt: 'asc' },
    });

  /** Every message handled, and any push it queued gone. */
  async function settled(): Promise<void> {
    const pending = await waitFor(
      () => prisma.notification.count({ where: { ...inOurSocieties(), status: NotificationStatus.PENDING } }),
      (n) => n === 0,
    );
    expect(pending).toBe(0);
    const ours = await prisma.notification.findMany({ where: inOurSocieties(), select: { id: true } });
    await pushesHandled(app, ours.map((n) => n.id));
  }

  /** An open round on a fresh service, open from `opened` until `deadline`, with these residents in it. */
  async function round(opened: Date, deadline: Date, joined: Resident[] = [], societyId = society.id): Promise<Round & { name: string }> {
    const name = `Remind ${serviceIds.length}`;
    const service = await prisma.service.create({
      data: { name, slug: `remind-${serviceIds.length}-${suffix}`, description: 'x', category: 'Home Care', active: true },
    });
    serviceIds.push(service.id);
    const row = await prisma.round.create({
      data: {
        societyId,
        serviceId: service.id,
        createdAt: opened,
        deadline,
        unitsCount: joined.length,
        tiers: { create: [{ threshold: 5, price: 900 }] },
        participants: { create: joined.map((r) => ({ residentId: r.id, units: 1 })) },
      },
    });
    return { ...row, name };
  }

  const runAt = (when: Date, societyIds = [society.id]) => {
    clock.set(when);
    return reminders.run(societyIds);
  };

  beforeAll(async () => {
    app = await createTestApp(sms, push, undefined, clock);
    prisma = app.get(PrismaService);
    reminders = app.get(ReminderSlotService);
    society = await prisma.society.create({ data: { name: 'Remind Society', city: 'Pune', inviteCode: randomInviteCode() } });
    other = await prisma.society.create({ data: { name: 'Remind Other', city: 'Pune', inviteCode: randomInviteCode() } });
    const mk = (societyId: string, name: string, over: Partial<Pick<Resident, 'active' | 'role' | 'roundReminders'>> = {}) =>
      prisma.resident.create({ data: { societyId, phone: randomPhone(), name, verifiedAt: new Date(), ...over } });
    alice = await mk(society.id, 'Alice');
    bob = await mk(society.id, 'Bob');
    outsider = await mk(other.id, 'Outsider');
    await mk(society.id, 'Reminders off', { roundReminders: false });
    await mk(society.id, 'Switched off', { active: false });
    await mk(society.id, 'Admin', { role: 'SUPER_ADMIN' });
    await prisma.pushSubscription.create({
      data: { residentId: bob.id, societyId: society.id, endpoint: `https://fcm.googleapis.com/fcm/send/${bob.id}`, p256dh: 'BKey', auth: 'auth' },
    });
  });

  afterEach(async () => {
    await settled();
    await prisma.notification.deleteMany({ where: inOurSocieties() });
    await prisma.round.deleteMany({ where: { societyId: { in: [society.id, other.id] } } });
    clock.reset();
    sms.messages = [];
    push.sent = [];
  });

  afterAll(async () => {
    await prisma.society.deleteMany({ where: { id: { in: [society.id, other.id] } } });
    await prisma.service.deleteMany({ where: { id: { in: serviceIds } } });
    await app.close();
  });

  it('reminds only those who can join and have not: by push, never by SMS (AC3, AC6, AC7, AC9)', async () => {
    const open = await round(at(0, 12), at(7, 18), [alice]);

    expect(await runAt(at(2, 10))).toEqual({ slot: { day: DAY0 + 2, hour: 10 }, reminded: 1, failedSocieties: 0 });

    // Not Alice (joined), nor the account switched off, the admin, or the one with reminders off.
    const rows = await prisma.notification.findMany({ where: inOurSocieties() });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      residentId: bob.id,
      roundId: open.id,
      type: NotificationType.ROUND_REMINDER,
      createdAt: at(2, 10),
    });
    expect(rows[0].body).toContain(open.name);

    await settled();
    expect(push.sent.map((s) => s.payload)).toEqual([expect.objectContaining({ url: `/rounds?join=${open.id}` })]);
    expect(sms.messages).toEqual([]);
  });

  it('a week-long round, run at every slot: day 2, day 4 and twice on day 6 (AC3, AC4)', async () => {
    await round(at(0, 12), at(7, 18));
    for (let day = 0; day <= 7; day += 1) {
      for (const hour of REMINDER_HOURS) await runAt(at(day, hour));
    }
    const slots = (await remindersTo(bob)).map((n) => slotAt(n.createdAt)).map((s) => [s!.day - DAY0, s!.hour]);
    expect(slots).toEqual([
      [2, 10],
      [4, 13],
      [6, 10],
      [6, 19],
    ]);
  });

  it('several open rounds make one message, naming only the ones that person has not joined (AC5)', async () => {
    const later = await round(at(0, 12), at(9, 18));
    const sooner = await round(at(0, 12), at(7, 18), [alice]);

    await runAt(at(2, 10));

    const [toBob, ...more] = await remindersTo(bob);
    expect(more).toHaveLength(0);
    expect(toBob.roundId).toBeNull();
    expect(toBob.body).toContain(`${sooner.name} and ${later.name}`); // soonest deadline first
    const toAlice = await remindersTo(alice);
    expect(toAlice).toHaveLength(1);
    expect(toAlice[0].roundId).toBe(later.id);
    expect(toAlice[0].body).not.toContain(sooner.name);
  });

  it('overlapping rounds still write to a person at most every second day', async () => {
    await round(at(0, 12), at(20, 18), [alice]);
    await round(at(1, 12), at(20, 18));

    await runAt(at(2, 10)); // the first round's day: Bob
    await runAt(at(3, 10)); // the second round's day: Alice, but Bob was written to yesterday
    expect(await remindersTo(bob)).toHaveLength(1);
    expect(await remindersTo(alice)).toHaveLength(1);
    await runAt(at(4, 13));
    expect(await remindersTo(bob)).toHaveLength(2);
  });

  it('a run repeated in the same slot adds nothing (a retried job)', async () => {
    await round(at(0, 12), at(3, 18));
    await runAt(at(2, 10));
    await settled();
    await runAt(new Date(at(2, 10).getTime() + 5_000));
    await settled();
    expect(await remindersTo(bob)).toHaveLength(1);
    expect(push.sent).toHaveLength(1);
  });

  it('a run more than an hour after its slot does nothing', async () => {
    await round(at(0, 12), at(3, 18));
    const late = new Date(at(2, 10).getTime() + 61 * 60_000);
    expect(await runAt(late)).toEqual({ slot: null, reminded: 0, failedSocieties: 0 });
    expect(await remindersTo(bob)).toHaveLength(0);
  });

  it('a round that has closed or been cancelled is not reminded about (AC6)', async () => {
    for (const status of [RoundStatus.CLOSED_MET, RoundStatus.CLOSED_EXPIRED, RoundStatus.CANCELLED]) {
      const over = await round(at(0, 12), at(3, 18));
      await prisma.round.update({ where: { id: over.id }, data: { status } });
    }
    expect((await runAt(at(2, 10))).reminded).toBe(0);
    // Beside an open one they are left out: a reminder names its round only when it is about just one.
    const open = await round(at(0, 12), at(3, 18));
    await runAt(at(2, 10));
    expect((await remindersTo(bob)).map((n) => n.roundId)).toEqual([open.id]);
  });

  it('a society that is switched off is not reminded', async () => {
    await round(at(0, 12), at(3, 18));
    await prisma.society.update({ where: { id: society.id }, data: { active: false } });
    try {
      expect((await runAt(at(2, 10))).reminded).toBe(0);
    } finally {
      await prisma.society.update({ where: { id: society.id }, data: { active: true } });
    }
    expect(await remindersTo(bob)).toHaveLength(0);
  });

  it('a reopened round is not reminded about within three hours of being announced again', async () => {
    const open = await round(at(0, 12), at(7, 18));
    await prisma.round.update({ where: { id: open.id }, data: { reopenCount: 1 } });
    await prisma.notification.create({
      data: {
        residentId: bob.id,
        roundId: open.id,
        type: NotificationType.ROUND_OPENED,
        status: NotificationStatus.SENT,
        body: 'BulkSaving: open',
        dedupeKey: `ROUND_OPENED:${open.id}:${bob.id}:c1`,
        createdAt: at(6, 9), // held until 10:00
      },
    });
    await runAt(at(6, 10));
    expect(await remindersTo(bob)).toHaveLength(0);
    await runAt(at(6, 19));
    expect(await remindersTo(bob)).toHaveLength(1);
  });

  it('one society failing does not stop the others, and the retry completes it without repeats', async () => {
    await round(at(0, 12), at(3, 18));
    await round(at(0, 12), at(3, 18), [], other.id);
    const both = [society.id, other.id];
    const stage = jest
      .spyOn(app.get(RoundNotificationsService), 'stageReminders')
      .mockRejectedValueOnce(new Error('forced failure'));

    const first = await runAt(at(2, 10), both);
    stage.mockRestore();
    expect(first.failedSocieties).toBe(1);
    // Exactly one of the two societies was reached.
    const reached = async () => [(await remindersTo(bob)).length, (await remindersTo(outsider)).length];
    expect((await reached()).sort()).toEqual([0, 1]);

    expect((await runAt(at(2, 10), both)).failedSocieties).toBe(0);
    expect(await reached()).toEqual([1, 1]);
  });

  it('the job fails when a society failed, so BullMQ retries it', async () => {
    // Both mocked: a real run takes in every society in the shared database.
    const run = jest.spyOn(reminders, 'run').mockResolvedValue({ slot: null, reminded: 3, failedSocieties: 1 });
    const due = jest.spyOn(app.get(ServiceDueReminderService), 'run').mockResolvedValue({ told: 2, failedSocieties: 0 });
    await expect(app.get(ReminderSlotProcessor).process()).rejects.toThrow(/failed for 1/);
    expect(due).toHaveBeenCalledTimes(1); // the due messages do not wait for the retry
    run.mockResolvedValue({ slot: null, reminded: 3, failedSocieties: 0 });
    await expect(app.get(ReminderSlotProcessor).process()).resolves.toMatchObject({ reminded: 3, dueAgain: { told: 2 } });
    due.mockResolvedValue({ told: 0, failedSocieties: 2 });
    await expect(app.get(ReminderSlotProcessor).process()).rejects.toThrow(/"due again" for 2/);
    run.mockRestore();
    due.mockRestore();
  });

  it('registers one schedule however often it boots, and replaces an outdated one', async () => {
    // Paused, so that no slot can come round and remind the whole shared database.
    await app.get(ReminderSlotProcessor).worker.pause();
    const queue = app.get<Queue>(getQueueToken(REMINDER_SLOT_QUEUE));
    const scheduler = app.get(ReminderSlotScheduler);
    // On a developer's own Redis this is the running app's schedule: put it back afterwards.
    const appsOwn = await queue.getJobScheduler(REMINDER_SCHEDULE_ID);
    try {
      await queue.upsertJobScheduler(REMINDER_SCHEDULE_ID, { pattern: '0 3 * * *', tz: 'Asia/Kolkata' });
      await scheduler.ensure();
      const registered = await queue.getJobScheduler(REMINDER_SCHEDULE_ID);
      expect(registered).toMatchObject(REMINDER_SCHEDULE);
      const next = new Date(registered!.next!);
      expect(REMINDER_HOURS.map((hour) => istInstant(istDay(next), hour).getTime())).toContain(next.getTime());

      await scheduler.ensure();
      expect(await queue.getJobSchedulersCount()).toBe(1);
      expect((await queue.getJobScheduler(REMINDER_SCHEDULE_ID))?.next).toBe(registered!.next);
    } finally {
      await queue.removeJobScheduler(REMINDER_SCHEDULE_ID);
      if (appsOwn) await scheduler.ensure();
    }
  });
});
