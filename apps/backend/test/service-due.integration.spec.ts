import { INestApplication } from '@nestjs/common';
import { type Notification, NotificationStatus, NotificationType, type Prisma, type Resident, RoundStatus, type Service, type Society } from '@prisma/client';
import type { AdminDueService, DueServiceDto, Page } from '@bulk/shared';
import request from 'supertest';
import { istDateLabel, istDay, istInstant } from '../src/common/ist';
import { AuthService } from '../src/modules/auth/auth.service';
import { ReminderSlotService } from '../src/modules/rounds/reminder-slot.service';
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
 * "Your service is due" (FEAT-054, ADR-0064) against real Postgres + Redis. Dates are set by the
 * TestClock, far enough ahead that nothing else in the shared database is due or newer; every run
 * of the 10:00 job names its societies.
 */
describe('Your service is due (FEAT-054)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let dueReminders: ServiceDueReminderService;
  let reminders: ReminderSlotService;
  const clock = new TestClock();
  const sms = new CapturingChannel();
  const push = new CapturingPushSender();
  const run = `due-${randomInviteCode().toLowerCase()}`;

  let society: Society;
  let other: Society;
  let ac: Service; // every 6 months
  let pest: Service; // every 3 months
  let never: Service; // no repeat
  let asha: Resident;
  let ravi: Resident;
  let outsider: Resident;
  let ashaToken: string;
  let adminToken: string;

  const YEAR = new Date().getFullYear() + 2;
  /** An instant in Indian time, `MM-DD` and hour, in a year nothing else uses. */
  const on = (monthDay: string, hour = 10, year = YEAR): Date => new Date(`${year}-${monthDay}T${String(hour).padStart(2, '0')}:00:00+05:30`);

  const as = (token: string) => ({
    get: (path: string) => request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${token}`),
    post: (path: string, body: object = {}) => request(app.getHttpServer()).post(path).set('Authorization', `Bearer ${token}`).send(body),
    patch: (path: string, body: object) => request(app.getHttpServer()).patch(path).set('Authorization', `Bearer ${token}`).send(body),
  });

  const listDue = async (token = ashaToken): Promise<DueServiceDto[]> => (await as(token).get('/catalog/due').expect(200)).body.data;

  /** A round of this service with these residents in it. */
  function round(service: Service, status: RoundStatus, residents: Resident[], data: Partial<Prisma.RoundUncheckedCreateInput> = {}) {
    return prisma.round.create({
      data: {
        societyId: society.id,
        serviceId: service.id,
        status,
        deadline: on('01-01', 10, YEAR + 5),
        unitsCount: residents.length,
        tiers: { create: [{ threshold: 5, price: 900 }] },
        participants: { create: residents.map((r) => ({ residentId: r.id, units: 1 })) },
        ...data,
      },
    });
  }
  const delivered = (service: Service, at: Date, residents: Resident[], data: Partial<Prisma.RoundUncheckedCreateInput> = {}) =>
    round(service, RoundStatus.DELIVERED, residents, { deliveredAt: at, deadline: at, ...data });

  const inOurSocieties = () => ({ resident: { societyId: { in: [society.id, other.id] } } });
  const toldTo = (resident: Resident): Promise<Notification[]> =>
    prisma.notification.findMany({ where: { residentId: resident.id, type: NotificationType.SERVICE_DUE }, orderBy: { createdAt: 'asc' } });
  const tellAt = (when: Date, societyIds = [society.id]) => {
    clock.set(when);
    return dueReminders.run(societyIds);
  };

  async function settled(): Promise<void> {
    const until = Date.now() + 8_000;
    for (;;) {
      const pending = await prisma.notification.count({ where: { ...inOurSocieties(), status: NotificationStatus.PENDING } });
      if (pending === 0) break;
      if (Date.now() > until) throw new Error(`${pending} message(s) still pending`);
      await new Promise((r) => setTimeout(r, 50));
    }
    const ours = await prisma.notification.findMany({ where: inOurSocieties(), select: { id: true } });
    await pushesHandled(app, ours.map((n) => n.id));
  }

  beforeAll(async () => {
    app = await createTestApp(sms, push, undefined, clock);
    prisma = app.get(PrismaService);
    dueReminders = app.get(ServiceDueReminderService);
    reminders = app.get(ReminderSlotService);
    const auth = app.get(AuthService);
    [society, other] = await Promise.all(
      ['Home', 'Other'].map((name) => prisma.society.create({ data: { name: `${name} ${run}`, city: 'Pune', inviteCode: randomInviteCode() } })),
    );
    const service = (name: string, repeatMonths: number | null) =>
      prisma.service.create({
        data: {
          name: `${name} ${run}`,
          slug: `${run}-${name.toLowerCase()}`,
          description: 'x',
          category: 'Home Care',
          repeatMonths,
          offerings: { create: [society, other].map((s) => ({ societyId: s.id, enabled: true })) },
        },
      });
    [ac, pest, never] = await Promise.all([service('AC', 6), service('Pest', 3), service('Never', null)]);
    const resident = (societyId: string, name: string, over: Partial<Pick<Resident, 'role'>> = {}) =>
      prisma.resident.create({ data: { societyId, phone: randomPhone(), name, verifiedAt: new Date(), ...over } });
    asha = await resident(society.id, 'Asha');
    ravi = await resident(society.id, 'Ravi');
    outsider = await resident(other.id, 'Outsider');
    const admin = await resident(society.id, 'Admin', { role: 'SUPER_ADMIN' });
    ashaToken = (await auth.issueTokens(asha)).accessToken;
    adminToken = (await auth.issueTokens(admin)).accessToken;
    await prisma.pushSubscription.create({
      data: { residentId: asha.id, societyId: society.id, endpoint: `https://fcm.googleapis.com/fcm/send/${asha.id}`, p256dh: 'BKey', auth: 'auth' },
    });
  });

  afterEach(async () => {
    await settled();
    await prisma.notification.deleteMany({ where: inOurSocieties() });
    await prisma.serviceAsk.deleteMany({ where: { societyId: { in: [society.id, other.id] } } });
    await prisma.serviceDone.deleteMany({ where: { societyId: { in: [society.id, other.id] } } });
    await prisma.round.deleteMany({ where: { societyId: { in: [society.id, other.id] } } });
    clock.reset();
    sms.messages = [];
    push.sent = [];
  });

  afterAll(async () => {
    await prisma.society.deleteMany({ where: { id: { in: [society.id, other.id] } } });
    await prisma.service.deleteMany({ where: { slug: { startsWith: `${run}-` } } });
    await app.close();
  });

  describe('what is due (AC2, AC3)', () => {
    it('six months after the last delivered round, in Indian dates, and not a day earlier', async () => {
      const done = new Date(`${YEAR}-01-12T00:30:00+05:30`); // still the 11th in UTC
      await delivered(ac, done, [asha]);

      clock.set(on('07-11', 23));
      expect(await listDue()).toEqual([]);
      clock.set(on('07-12', 0));
      expect(await listDue()).toEqual([
        {
          service: expect.objectContaining({ id: ac.id, name: ac.name, unitLabel: 'unit' }),
          repeatMonths: 6,
          lastDoneAt: done.toISOString(),
          dueOn: `${YEAR}-07-12`,
          askedByMe: false,
          openRoundId: null,
        },
      ]);
      // Years later it still says so.
      clock.set(on('01-01', 10, YEAR + 3));
      expect(await listDue()).toHaveLength(1);
    });

    it('a due date that does not exist is the last day of that month', async () => {
      await delivered(ac, on('08-31'), [asha]);
      const lastOfFebruary = istDay(on('03-01', 0, YEAR + 1)) - 1;
      clock.set(istInstant(lastOfFebruary - 1, 23));
      expect(await listDue()).toEqual([]);
      clock.set(istInstant(lastOfFebruary));
      expect((await listDue()).map((d) => d.dueOn)).toEqual([istDateLabel(lastOfFebruary)]);
    });

    it('counts from the newest of several, a rated one as much as a delivered one', async () => {
      await delivered(ac, on('01-10'), [asha]);
      await round(ac, RoundStatus.RATED, [asha], { deliveredAt: on('03-10') });
      clock.set(on('09-09'));
      expect(await listDue()).toEqual([]);
      clock.set(on('09-10'));
      expect((await listDue()).map((d) => d.dueOn)).toEqual([`${YEAR}-09-10`]);
    });

    it('longest due first', async () => {
      await delivered(ac, on('01-10'), [asha]); // due 10 July
      await delivered(pest, on('02-01'), [asha]); // due 1 May
      clock.set(on('08-01'));
      expect((await listDue()).map((d) => d.service.id)).toEqual([pest.id, ac.id]);
    });

    it('not: a cancelled round, one without a repeat, a neighbour’s, or one from another society', async () => {
      await delivered(ac, on('01-10'), [asha], { status: RoundStatus.CANCELLED });
      await delivered(never, on('01-10'), [asha]);
      await delivered(pest, on('01-10'), [ravi]);
      await delivered(pest, on('01-10'), [asha], { societyId: other.id }); // before she moved here
      clock.set(on('12-01'));
      expect(await listDue()).toEqual([]);
    });

    it('not while the service is switched off, for everyone or in this society', async () => {
      await delivered(ac, on('01-10'), [asha]);
      clock.set(on('08-01'));
      const offering = { societyId_serviceId: { societyId: society.id, serviceId: ac.id } };
      await prisma.serviceOffering.update({ where: offering, data: { enabled: false } });
      expect(await listDue()).toEqual([]);
      await prisma.serviceOffering.update({ where: offering, data: { enabled: true } });
      await prisma.service.update({ where: { id: ac.id }, data: { active: false } });
      expect(await listDue()).toEqual([]);
      await prisma.service.update({ where: { id: ac.id }, data: { active: true } });
      expect(await listDue()).toHaveLength(1);
    });

    it.each([RoundStatus.OPEN, RoundStatus.CLOSED_MET, RoundStatus.ASSIGNED])('not while they are in a round of it that is %s', async (status) => {
      await delivered(ac, on('01-10'), [asha, ravi]);
      // An open round is a reminder every second day of its age, which would take Ravi's day.
      await round(ac, status, [asha], { createdAt: on('07-09', 12) });
      clock.set(on('08-01'));
      expect(await listDue()).toEqual([]);
      // Ravi is not in it, so he is still told.
      await tellAt(on('07-10'));
      expect([(await toldTo(asha)).length, (await toldTo(ravi)).length]).toEqual([0, 1]);
    });

    it('says when a group buy is open to join, and when they have asked (AC3, AC4)', async () => {
      await delivered(ac, on('01-10'), [asha]);
      await delivered(pest, on('01-10'), [asha]);
      const open = await round(ac, RoundStatus.OPEN, [ravi]);
      clock.set(on('08-01'));
      await as(ashaToken).post(`/catalog/${pest.id}/ask`).expect(200);
      const byService = new Map((await listDue()).map((d) => [d.service.id, d]));
      expect(byService.get(ac.id)).toMatchObject({ openRoundId: open.id, askedByMe: false });
      expect(byService.get(pest.id)).toMatchObject({ openRoundId: null, askedByMe: true });
    });
  });

  describe('"Already done" (AC5)', () => {
    it('clears it, and the months count from that day', async () => {
      await delivered(ac, on('01-10'), [asha]);
      clock.set(on('08-01'));
      const res = await as(ashaToken).post(`/catalog/${ac.id}/done`).expect(200);
      expect(res.body.data).toEqual([]);
      clock.set(on('01-31', 10, YEAR + 1));
      expect(await listDue()).toEqual([]);
      clock.set(on('02-01', 10, YEAR + 1));
      expect(await listDue()).toEqual([expect.objectContaining({ dueOn: `${YEAR + 1}-02-01`, lastDoneAt: on('08-01').toISOString() })]);
      // Said again: the later day counts, and there is still one record.
      await as(ashaToken).post(`/catalog/${ac.id}/done`).expect(200);
      expect(await listDue()).toEqual([]);
      expect(await prisma.serviceDone.count({ where: { residentId: asha.id } })).toBe(1);
    });

    it('a job delivered through us after that counts again', async () => {
      await prisma.serviceDone.create({ data: { residentId: asha.id, societyId: society.id, serviceId: ac.id, doneAt: on('01-10') } });
      await delivered(ac, on('04-10'), [asha]);
      clock.set(on('10-10'));
      expect((await listDue()).map((d) => d.dueOn)).toEqual([`${YEAR}-10-10`]);
    });

    it('takes back their ask, and only theirs, so the next group buy does not add them', async () => {
      await delivered(ac, on('01-10'), [asha, ravi]);
      clock.set(on('08-01'));
      await as(ashaToken).post(`/catalog/${ac.id}/ask`).expect(200);
      await prisma.serviceAsk.create({ data: { residentId: ravi.id, societyId: society.id, serviceId: ac.id } });
      await as(ashaToken).post(`/catalog/${ac.id}/done`).expect(200);
      expect((await prisma.serviceAsk.findMany({ where: { serviceId: ac.id } })).map((a) => a.residentId)).toEqual([ravi.id]);
    });

    it('is the caller’s own: a neighbour is still due', async () => {
      await delivered(ac, on('01-10'), [asha, ravi]);
      clock.set(on('08-01'));
      await as(ashaToken).post(`/catalog/${ac.id}/done`).expect(200);
      const raviToken = (await app.get(AuthService).issueTokens(ravi)).accessToken;
      expect(await listDue(raviToken)).toHaveLength(1);
    });

    it('404 for a service this society does not offer, 401 without a session', async () => {
      const elsewhere = await prisma.service.create({ data: { name: 'x', slug: `${run}-elsewhere`, description: 'x', category: 'Home Care' } });
      await as(ashaToken).post(`/catalog/${elsewhere.id}/done`).expect(404);
      await as(ashaToken).post('/catalog/nope/done').expect(404);
      await request(app.getHttpServer()).get('/catalog/due').expect(401);
      await request(app.getHttpServer()).post(`/catalog/${ac.id}/done`).expect(401);
      expect(await prisma.serviceDone.count({ where: { residentId: asha.id } })).toBe(0);
    });
  });

  describe('the 10:00 message (AC6, AC7, AC8)', () => {
    it('once on the due date, by push and in the app, never by SMS', async () => {
      await delivered(ac, on('01-10'), [asha]);
      expect(await tellAt(on('07-09'))).toEqual({ told: 0, failedSocieties: 0 });
      expect(await tellAt(on('07-10'))).toEqual({ told: 1, failedSocieties: 0 });
      await settled();
      const [message] = await toldTo(asha);
      expect(message).toMatchObject({ roundId: null, status: NotificationStatus.SENT, createdAt: on('07-10') });
      expect(message.body).toBe(`BulkSaving: ${ac.name} is due again. You last had it done on 10 Jan ${YEAR}. Open the app to get it done with your neighbours.`);
      expect(push.sent.map((s) => s.payload)).toEqual([expect.objectContaining({ title: 'Due again 🔧', url: '/' })]);
      expect(sms.messages).toEqual([]);

      const inbox = (await as(ashaToken).get('/notifications').expect(200)).body.data as Page<{ title: string; url: string }>;
      expect(inbox.items[0]).toMatchObject({ title: 'Due again 🔧', url: '/' });

      // Neither the same day again nor any day after.
      for (const day of ['07-10', '07-11', '07-14', '07-17']) await tellAt(on(day));
      expect(await toldTo(asha)).toHaveLength(1);
      expect(push.sent).toHaveLength(1);
    });

    it('only at 10:00, not at the other reminder hours', async () => {
      await delivered(ac, on('01-10'), [asha]);
      for (const hour of [9, 12, 13, 19]) expect((await tellAt(on('07-10', hour))).told).toBe(0);
      expect((await tellAt(on('07-10', 10))).told).toBe(1);
    });

    it('one a day: the second service goes the next morning', async () => {
      await delivered(ac, on('01-10'), [asha]); // both due 10 July
      await delivered(pest, on('04-10'), [asha]);
      await tellAt(on('07-10'));
      await tellAt(on('07-10'));
      expect(await toldTo(asha)).toHaveLength(1);
      await tellAt(on('07-11'));
      const bodies = (await toldTo(asha)).map((n) => n.body);
      expect(bodies).toHaveLength(2);
      expect(bodies[0]).toContain(ac.name); // same date: by name
      expect(bodies[1]).toContain(pest.name);
    });

    it('up to seven days late if the server was off, and not on the eighth (AC8)', async () => {
      await delivered(ac, on('01-10'), [asha]); // due 10 July
      await delivered(ac, on('01-11'), [ravi]); // due 11 July
      await tellAt(on('07-18'));
      expect([(await toldTo(asha)).length, (await toldTo(ravi)).length]).toEqual([0, 1]);
      expect(await listDue()).toHaveLength(1); // the card still shows
    });

    it('a rate switched on later does not write to everyone who had it years ago', async () => {
      await delivered(ac, on('01-10', 10, YEAR - 1), [asha, ravi]);
      expect((await tellAt(on('07-10'))).told).toBe(0);
    });

    it('not to someone who asked already, has reminders off, or is switched off', async () => {
      await delivered(ac, on('01-10'), [asha, ravi]);
      await prisma.serviceAsk.create({ data: { residentId: asha.id, societyId: society.id, serviceId: ac.id } });
      const tellable = async () => {
        await prisma.notification.deleteMany({ where: inOurSocieties() });
        return (await tellAt(on('07-10'))).told;
      };
      expect(await tellable()).toBe(1); // Ravi
      await settled();
      for (const off of [{ roundReminders: false }, { active: false }]) {
        await prisma.resident.update({ where: { id: ravi.id }, data: off });
        expect(await tellable()).toBe(0);
        await prisma.resident.update({ where: { id: ravi.id }, data: { roundReminders: true, active: true } });
      }
      await prisma.society.update({ where: { id: society.id }, data: { active: false } });
      expect(await tellable()).toBe(0);
      await prisma.society.update({ where: { id: society.id }, data: { active: true } });
      expect(await tellable()).toBe(1);
    });

    it('not on a day with a group-buy reminder, whatever its hour; the next free day instead', async () => {
      await delivered(ac, on('01-10'), [asha, ravi]); // due 10 July
      // A pest round opened on 6 July: day 4 is 10 July, reminded at 13:00. Ravi has joined it.
      await round(pest, RoundStatus.OPEN, [ravi], { createdAt: on('07-06', 12), deadline: on('07-25', 18) });

      await tellAt(on('07-10'));
      expect([(await toldTo(asha)).length, (await toldTo(ravi)).length]).toEqual([0, 1]);
      clock.set(on('07-10', 13));
      expect((await reminders.run([society.id])).reminded).toBe(1); // Asha, about the pest round

      await tellAt(on('07-11'));
      expect(await toldTo(asha)).toHaveLength(1);
    });

    it('not after a reminder sent that morning, even if they have joined since', async () => {
      await delivered(ac, on('01-10'), [asha]); // due 10 July
      const open = await round(pest, RoundStatus.OPEN, [], { createdAt: on('07-09', 12), deadline: on('07-25', 18) });
      await prisma.notification.create({
        data: { residentId: asha.id, roundId: open.id, type: NotificationType.ROUND_REMINDER, dedupeKey: `${run}-reminder`, body: 'x', status: NotificationStatus.SENT, createdAt: on('07-10') },
      });
      await prisma.roundParticipant.create({ data: { roundId: open.id, residentId: asha.id, units: 1 } });
      expect((await tellAt(on('07-10'))).told).toBe(0);
      expect((await tellAt(on('07-11'))).told).toBe(1);
    });

    it('not with the news of a group buy that opened overnight; the next morning instead', async () => {
      await delivered(ac, on('01-10'), [asha, ravi]); // due 10 July
      const opened = (resident: Resident, at: Date) =>
        prisma.notification.create({
          data: { residentId: resident.id, type: NotificationType.ROUND_OPENED, dedupeKey: `${run}-opened-${resident.id}`, body: 'x', status: NotificationStatus.SENT, createdAt: at },
        });
      await opened(asha, on('07-09', 21)); // held until 10:00
      await opened(ravi, on('07-09', 20)); // heard about it last evening
      await tellAt(on('07-10'));
      expect([(await toldTo(asha)).length, (await toldTo(ravi)).length]).toEqual([0, 1]);
      await tellAt(on('07-11'));
      expect(await toldTo(asha)).toHaveLength(1);
    });

    it('two runs at once still write one message, though what is due changed between them', async () => {
      await delivered(ac, on('01-10'), [asha]); // both due 10 July; AC comes first
      await delivered(pest, on('04-10'), [asha]);
      const original = reminders.remindedOn.bind(reminders);
      let second: Promise<unknown> | undefined;
      const spy = jest.spyOn(reminders, 'remindedOn').mockImplementationOnce(async (...args) => {
        // The first run has chosen AC and not written it. Asha asks for AC, and another run starts.
        await prisma.serviceAsk.create({ data: { residentId: asha.id, societyId: society.id, serviceId: ac.id } });
        second = dueReminders.run([society.id]);
        await new Promise((r) => setTimeout(r, 500));
        return original(...args);
      });
      expect(await tellAt(on('07-10'))).toEqual({ told: 1, failedSocieties: 0 });
      spy.mockRestore();
      expect(await second).toEqual({ told: 0, failedSocieties: 0 });
      expect(await toldTo(asha)).toHaveLength(1);
    });

    it('one society failing does not stop the others, and the retry completes it', async () => {
      await delivered(ac, on('01-10'), [asha]);
      await delivered(ac, on('01-10'), [outsider], { societyId: other.id });
      const both = [society.id, other.id];
      const remindedOn = jest.spyOn(reminders, 'remindedOn').mockRejectedValueOnce(new Error('forced failure'));
      expect(await tellAt(on('07-10'), both)).toEqual({ told: 1, failedSocieties: 1 });
      remindedOn.mockRestore();
      await settled();
      expect((await tellAt(on('07-10'), both)).failedSocieties).toBe(0);
      expect([(await toldTo(asha)).length, (await toldTo(outsider)).length]).toEqual([1, 1]);
    });
  });

  describe('for the admin (AC1, AC9)', () => {
    const counts = async (query = ''): Promise<Page<AdminDueService>> => (await as(adminToken).get(`/admin/services/due${query}`).expect(200)).body.data;
    const ours = (page: Page<AdminDueService>) =>
      page.items.filter((row) => [society.id, other.id].includes(row.society.id)).map((row) => [row.society.id, row.service.id, row.dueCount]);

    it('counts residents per society and service, most first, without anyone’s name', async () => {
      await delivered(ac, on('01-10'), [asha, ravi]);
      await delivered(pest, on('01-10'), [asha]);
      await delivered(ac, on('01-10'), [outsider], { societyId: other.id });
      clock.set(on('08-01'));
      const page = await counts('?limit=50');
      const rows = ours(page);
      expect(rows[0]).toEqual([society.id, ac.id, 2]);
      expect(rows.slice(1)).toEqual(expect.arrayContaining([[society.id, pest.id, 1], [other.id, ac.id, 1]]));
      expect(rows).toHaveLength(3);
      const text = JSON.stringify(page);
      for (const who of [asha, ravi, outsider]) expect(text).not.toContain(who.phone);
    });

    it('a page at a time, each pair once', async () => {
      await delivered(ac, on('01-10'), [asha]);
      await delivered(pest, on('01-10'), [asha]);
      clock.set(on('08-01'));
      const seen: string[] = [];
      let cursor: string | null = null;
      do {
        const page: Page<AdminDueService> = await counts(`?limit=1${cursor ? `&cursor=${cursor}` : ''}`);
        expect(page.items.length).toBeLessThanOrEqual(1);
        seen.push(...page.items.map((row) => `${row.society.id}.${row.service.id}`));
        cursor = page.nextCursor;
      } while (cursor);
      expect(new Set(seen).size).toBe(seen.length);
      expect(seen).toEqual(expect.arrayContaining([`${society.id}.${ac.id}`, `${society.id}.${pest.id}`]));
      // A cursor whose pair has gone ends the list instead of starting it over.
      expect(await counts('?cursor=gone.gone')).toMatchObject({ items: [], nextCursor: null });
    });

    it('leaves out a pair with a group buy open already, and accounts switched off', async () => {
      await delivered(ac, on('01-10'), [asha]);
      await delivered(pest, on('01-10'), [ravi]);
      await round(ac, RoundStatus.OPEN, []);
      await prisma.resident.update({ where: { id: ravi.id }, data: { active: false } });
      clock.set(on('08-01'));
      expect(ours(await counts('?limit=50'))).toEqual([]);
      await prisma.resident.update({ where: { id: ravi.id }, data: { active: true } });
    });

    it('is for super-admins only', async () => {
      await as(ashaToken).get('/admin/services/due').expect(403);
    });

    it('"repeat every" is 1 to 24 whole months; empty at first; null switches it off (AC1)', async () => {
      const body = { name: `Form ${run}`, slug: `${run}-form`, description: 'x', category: 'Home Care' };
      for (const repeatMonths of [0, 25, 1.5, '6', null]) {
        await as(adminToken).post('/admin/services', { ...body, repeatMonths }).expect(400);
      }
      const created = (await as(adminToken).post('/admin/services', body).expect(201)).body.data;
      expect(created.repeatMonths).toBeNull();
      const set = async (change: object) => (await as(adminToken).patch(`/admin/services/${created.id}`, change).expect(200)).body.data.repeatMonths;
      expect(await set({ repeatMonths: 24 })).toBe(24);
      expect(await set({ name: `Form 2 ${run}` })).toBe(24); // left out: unchanged
      expect(await set({ repeatMonths: null })).toBeNull();
      await as(adminToken).patch(`/admin/services/${created.id}`, { repeatMonths: 25 }).expect(400);
    });
  });
});
