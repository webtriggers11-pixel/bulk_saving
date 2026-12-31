import { getQueueToken } from '@nestjs/bullmq';
import { INestApplication } from '@nestjs/common';
import type { Resident, Round, RoundParticipant, RoundStatus, Service, Society, Vendor } from '@prisma/client';
import type { Queue } from 'bullmq';
import request from 'supertest';
import type {
  AdminCommissionReportDto,
  AdminCommissionRow,
  AdminRoundCommission,
  AdminRoundDetailDto,
  MyRoundDto,
  Page,
  RoundDto,
  VendorDto,
} from '@bulk/shared';
import { ErrorCode } from '../src/common/error-codes';
import { AuthService } from '../src/modules/auth/auth.service';
import { ROUND_CLOSING_QUEUE } from '../src/modules/rounds/round-closing.scheduler';
import { PrismaService } from '../src/prisma/prisma.service';
import { CapturingChannel, createTestApp, randomInviteCode, randomPhone } from './helpers/test-app';

/**
 * FEAT-056 (ADR-0066), against real Postgres: the rate a vendor usually pays, the rate and the
 * settlement kept with a job, and the reports. Every spec shares one database, so platform-wide
 * totals are compared before and after, and the by-month rows use months far in the future that
 * only this suite has. Nothing here is named "commission": the last test looks for that word.
 */
describe('Commission per job (integration, needs DB + Redis)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let society: Society;
  let elsewhere: Society;
  let admin: Resident;
  let alice: Resident;
  let bob: Resident;
  let dave: Resident; // lives in `elsewhere`
  let adminToken: string;
  let aliceToken: string;
  let service: Service;
  let usual: Vendor; // usually 12.5%
  let plain: Vendor; // no usual rate
  const vendorIds: string[] = [];
  const suffix = randomInviteCode();

  type Method = 'get' | 'post' | 'patch' | 'put';
  const call = (method: Method, path: string, body?: object, token = adminToken): request.Test => {
    const req = request(app.getHttpServer())[method](path).set('Authorization', `Bearer ${token}`);
    return body ? req.send(body) : req;
  };

  const mkVendor = async (name: string, commissionBps: number | null = null): Promise<Vendor> => {
    const vendor = await prisma.vendor.create({ data: { name: `${name} ${suffix}`, phone: '+919811111111', commissionBps } });
    vendorIds.push(vendor.id);
    return vendor;
  };

  /** A round straight into the database, with its pledges in order: `[resident, units, paid]`. */
  const mkRound = async (
    status: RoundStatus,
    pledges: Array<[Resident, number, boolean?]>,
    over: Partial<
      Pick<Round, 'societyId' | 'vendorId' | 'finalPrice' | 'commissionBps' | 'commissionSettled' | 'commissionSettledAt' | 'deliveredAt'>
    > = {},
  ): Promise<{ id: string; participants: RoundParticipant[] }> => {
    const { id } = await prisma.round.create({
      data: {
        societyId: society.id,
        serviceId: service.id,
        status,
        unitsCount: pledges.reduce((sum, [, units]) => sum + units, 0),
        deadline: new Date(Date.now() + (status === 'OPEN' ? 7 : -1) * 86_400_000),
        tiers: { create: [{ threshold: 5, price: 900 }] },
        ...over,
      },
    });
    const participants: RoundParticipant[] = [];
    for (const [resident, units, paid] of pledges) {
      participants.push(
        await prisma.roundParticipant.create({
          data: { roundId: id, residentId: resident.id, units, paymentCollectedAt: paid ? new Date() : null },
        }),
      );
    }
    return { id, participants };
  };

  /** A finished job of one paid pledge. */
  const mkDelivered = (price: number, units: number, bps: number | null, over: Parameters<typeof mkRound>[2] = {}) =>
    mkRound('DELIVERED', [[alice, units, true]], {
      vendorId: plain.id,
      finalPrice: price,
      commissionBps: bps,
      deliveredAt: new Date(),
      ...over,
    });

  const dbRound = (id: string): Promise<Round> => prisma.round.findUniqueOrThrow({ where: { id } });
  const commissionOf = async (id: string): Promise<AdminRoundCommission | null> =>
    ((await call('get', `/admin/rounds/${id}`).expect(200)).body.data as AdminRoundDetailDto).commission;
  const setCommission = (id: string, body: object): request.Test => call('patch', `/admin/rounds/${id}/commission`, body);
  const assign = (id: string, body: object): request.Test => call('post', `/admin/rounds/${id}/assign`, { finalPrice: 800, ...body });
  const setPaid = (roundId: string, participantId: string, collected: boolean): request.Test =>
    call('put', `/admin/rounds/${roundId}/participants/${participantId}/payment`, { collected }).expect(200);
  const report = async (): Promise<AdminCommissionReportDto> =>
    (await call('get', '/admin/reports/commission').expect(200)).body.data as AdminCommissionReportDto;

  /** Every row of a group, walking the pages. */
  const allRows = async (group: 'vendor' | 'society'): Promise<AdminCommissionRow[]> => {
    const rows: AdminCommissionRow[] = [];
    let cursor: string | null = null;
    do {
      const res: request.Response = await call(
        'get',
        `/admin/reports/commission/by/${group}?limit=50${cursor ? `&cursor=${cursor}` : ''}`,
      ).expect(200);
      const page = res.body.data as Page<AdminCommissionRow>;
      rows.push(...page.items);
      cursor = page.nextCursor;
    } while (cursor);
    return rows;
  };

  beforeAll(async () => {
    app = await createTestApp(new CapturingChannel());
    prisma = app.get(PrismaService);
    const auth = app.get(AuthService);
    society = await prisma.society.create({ data: { name: `Rate Society ${suffix}`, city: 'Pune', inviteCode: randomInviteCode() } });
    elsewhere = await prisma.society.create({ data: { name: `Rate Elsewhere ${suffix}`, city: 'Pune', inviteCode: randomInviteCode() } });
    const mk = (societyId: string, name: string, role: 'RESIDENT' | 'SUPER_ADMIN' = 'RESIDENT'): Promise<Resident> =>
      prisma.resident.create({ data: { societyId, name, role, phone: randomPhone(), verifiedAt: new Date() } });
    admin = await mk(society.id, 'Admin', 'SUPER_ADMIN');
    alice = await mk(society.id, 'Alice');
    bob = await mk(society.id, 'Bob');
    dave = await mk(elsewhere.id, 'Dave');
    adminToken = (await auth.issueTokens(admin)).accessToken;
    aliceToken = (await auth.issueTokens(alice)).accessToken;
    service = await prisma.service.create({
      data: { name: `Rate Service ${suffix}`, slug: `rate-${suffix.toLowerCase()}`, description: 'x', category: 'Home Care', active: true },
    });
    await prisma.serviceOffering.create({ data: { societyId: society.id, serviceId: service.id, enabled: true } });
    usual = await mkVendor('Rate Usual', 1250);
    plain = await mkVendor('Rate Plain');
  });

  afterAll(async () => {
    const ids = [society.id, elsewhere.id];
    const queue = app.get<Queue>(getQueueToken(ROUND_CLOSING_QUEUE));
    const rounds = await prisma.round.findMany({ where: { societyId: { in: ids } }, select: { id: true } });
    for (const { id } of rounds) await (await queue.getJob(id))?.remove();
    await prisma.service.delete({ where: { id: service.id } });
    await prisma.society.deleteMany({ where: { id: { in: ids } } });
    await prisma.vendor.deleteMany({ where: { id: { in: vendorIds } } });
    await app.close();
  });

  const BAD_RATES: Array<[string, unknown]> = [
    ['over 50%', 5050],
    ['negative', -50],
    ['not a step of 0.5%', 1275],
    ['a fraction of a basis point', 12.5],
    ['a string', '1250'],
  ];

  describe('a vendor’s usual commission (AC1)', () => {
    it('is kept on create, changed and cleared on update, and listed', async () => {
      const created = (await call('post', '/admin/vendors', { name: `Rate New ${suffix}`, phone: '98123456', commissionBps: 1250 }).expect(201)).body
        .data as VendorDto;
      vendorIds.push(created.id);
      expect(created.commissionBps).toBe(1250);

      const patch = async (body: object): Promise<number | null> =>
        ((await call('patch', `/admin/vendors/${created.id}`, body).expect(200)).body.data as VendorDto).commissionBps;
      expect(await patch({ commissionBps: 1500 })).toBe(1500);
      // An absent field changes nothing.
      expect(await patch({ notes: 'Prompt' })).toBe(1500);
      expect(await patch({ commissionBps: null })).toBeNull();
      expect(await patch({ commissionBps: 0 })).toBe(0);
      expect(await patch({ commissionBps: 5000 })).toBe(5000);

      const listed = (await call('get', `/admin/vendors?q=${encodeURIComponent(`Rate New ${suffix}`)}`).expect(200)).body.data as Page<VendorDto>;
      expect(listed.items).toEqual([expect.objectContaining({ id: created.id, commissionBps: 5000 })]);
    });

    it('is optional: left out, there is none', async () => {
      const created = (await call('post', '/admin/vendors', { name: `Rate None ${suffix}`, phone: '98123456' }).expect(201)).body.data as VendorDto;
      vendorIds.push(created.id);
      expect(created.commissionBps).toBeNull();
    });

    it.each(BAD_RATES)('refuses one that is %s (400)', async (_label, commissionBps) => {
      await call('post', '/admin/vendors', { name: 'V', phone: '98123456', commissionBps }).expect(400);
      await call('patch', `/admin/vendors/${plain.id}`, { commissionBps }).expect(400);
      expect((await prisma.vendor.findUniqueOrThrow({ where: { id: plain.id } })).commissionBps).toBeNull();
    });
  });

  describe('the rate kept with a job (AC2)', () => {
    it('is the vendor’s usual one unless the admin says otherwise; null means none', async () => {
      const cases: Array<[object, number | null]> = [
        [{ vendorId: usual.id }, 1250],
        [{ vendorId: usual.id, commissionBps: 1000 }, 1000],
        [{ vendorId: usual.id, commissionBps: 0 }, 0],
        [{ vendorId: usual.id, commissionBps: null }, null],
        [{ vendorId: plain.id }, null],
        [{ vendorId: plain.id, commissionBps: 1500 }, 1500],
      ];
      for (const [body, bps] of cases) {
        const { id } = await mkRound('CLOSED_MET', [[alice, 1]]);
        const detail = (await assign(id, body).expect(201)).body.data as AdminRoundDetailDto;
        expect(detail.commission?.bps).toBe(bps);
        expect(await dbRound(id)).toMatchObject({ status: 'ASSIGNED', commissionBps: bps });
      }
    });

    it('stays as it was when the vendor’s usual rate changes', async () => {
      const vendor = await mkVendor('Rate Changing', 1000);
      const { id } = await mkRound('CLOSED_MET', [[alice, 5]]);
      await assign(id, { vendorId: vendor.id }).expect(201);
      const before = await dbRound(id);

      await call('patch', `/admin/vendors/${vendor.id}`, { commissionBps: 2000 }).expect(200);
      expect(await dbRound(id)).toEqual(before);
      expect(await commissionOf(id)).toMatchObject({ bps: 1000, expected: 400 });
      await call('patch', `/admin/vendors/${vendor.id}`, { commissionBps: null }).expect(200);
      expect((await commissionOf(id))?.bps).toBe(1000);
    });

    it.each(BAD_RATES)('refuses one that is %s (400), and assigns nothing', async (_label, commissionBps) => {
      const { id } = await mkRound('CLOSED_MET', [[alice, 1]]);
      await assign(id, { vendorId: usual.id, commissionBps }).expect(400);
      expect(await dbRound(id)).toMatchObject({ status: 'CLOSED_MET', vendorId: null, commissionBps: null });
    });
  });

  it('earns on paid units once delivered; the rest is still expected (AC3)', async () => {
    const { id, participants } = await mkRound('CLOSED_MET', [
      [alice, 4],
      [bob, 2],
    ]);
    expect(await commissionOf(id)).toBeNull(); // no vendor yet

    // ₹800 × 6 units × 12.5% = ₹600.
    await assign(id, { vendorId: usual.id }).expect(201);
    await setPaid(id, participants[0].id, true);
    expect(await commissionOf(id)).toEqual({ bps: 1250, earned: 0, expected: 600, settled: null, settledAt: null, outstanding: 0 });

    await call('post', `/admin/rounds/${id}/deliver`).expect(201);
    expect(await commissionOf(id)).toMatchObject({ earned: 400, expected: 200, outstanding: 400 });

    await setPaid(id, participants[1].id, true);
    expect(await commissionOf(id)).toMatchObject({ earned: 600, expected: 0, outstanding: 600 });
  });

  describe('PATCH /admin/rounds/:id/commission', () => {
    it('settles, keeps the date while the amount stays, moves it when it changes, and undoes (AC4)', async () => {
      const { id, participants } = await mkRound('DELIVERED', [[alice, 4, true]], {
        vendorId: usual.id,
        finalPrice: 800,
        commissionBps: 1250,
        deliveredAt: new Date(),
      });
      const before = Date.now();
      const settled = ((await setCommission(id, { settled: 400 }).expect(200)).body.data as AdminRoundDetailDto).commission;
      expect(settled).toMatchObject({ bps: 1250, earned: 400, settled: 400, outstanding: 0 });
      expect(new Date(settled?.settledAt ?? 0).getTime()).toBeGreaterThanOrEqual(before - 1_000);

      const longAgo = new Date('2026-01-05T10:00:00.000Z');
      await prisma.round.update({ where: { id }, data: { commissionSettledAt: longAgo } });
      // The same amount again, and a change of the rate alone, keep the date.
      await setCommission(id, { settled: 400 }).expect(200);
      expect(await commissionOf(id)).toMatchObject({ settled: 400, settledAt: longAgo.toISOString() });
      await setCommission(id, { bps: 1500 }).expect(200);
      expect(await commissionOf(id)).toMatchObject({ bps: 1500, earned: 480, settled: 400, settledAt: longAgo.toISOString(), outstanding: 80 });
      // A new amount is a new date.
      await setCommission(id, { settled: 480 }).expect(200);
      const changed = await commissionOf(id);
      expect(changed).toMatchObject({ settled: 480, outstanding: 0 });
      expect(new Date(changed?.settledAt ?? 0).getTime()).toBeGreaterThan(longAgo.getTime());

      // A payment mark taken back after settling shows, rather than hides, the difference.
      await setPaid(id, participants[0].id, false);
      expect(await commissionOf(id)).toMatchObject({ earned: 0, expected: 480, settled: 480, outstanding: -480 });

      await setCommission(id, { settled: null }).expect(200);
      expect(await commissionOf(id)).toMatchObject({ bps: 1500, settled: null, settledAt: null, outstanding: 0 });
      expect(await dbRound(id)).toMatchObject({ commissionSettled: null, commissionSettledAt: null });
    });

    it('refuses to remove the rate while the job is settled; both at once is fine', async () => {
      const { id } = await mkDelivered(800, 4, 1250, { commissionSettled: 400, commissionSettledAt: new Date() });
      const refused = await setCommission(id, { bps: null }).expect(409);
      expect(refused.body.error.code).toBe(ErrorCode.COMMISSION_SETTLED);
      expect(await commissionOf(id)).toMatchObject({ bps: 1250, settled: 400 });
      await setCommission(id, { bps: null, settled: null }).expect(200);
      expect(await commissionOf(id)).toMatchObject({ bps: null, settled: null, settledAt: null });
    });

    it('settling needs a delivered job (409)', async () => {
      const { id } = await mkRound('ASSIGNED', [[alice, 4, true]], { vendorId: usual.id, finalPrice: 800, commissionBps: 1250 });
      const res = await setCommission(id, { settled: 400 }).expect(409);
      expect(res.body.error.code).toBe(ErrorCode.COMMISSION_NOT_ALLOWED);
      expect(await commissionOf(id)).toMatchObject({ settled: null });
      // The rate can be changed before delivery.
      await setCommission(id, { bps: 1000 }).expect(200);
      expect(await commissionOf(id)).toMatchObject({ bps: 1000, expected: 320 });
    });

    it('settling needs a rate (409), which can come in the same request', async () => {
      const { id } = await mkDelivered(800, 4, null);
      const res = await setCommission(id, { settled: 400 }).expect(409);
      expect(res.body.error.code).toBe(ErrorCode.COMMISSION_NOT_ALLOWED);
      await setCommission(id, { bps: 1250, settled: 400 }).expect(200);
      expect(await commissionOf(id)).toMatchObject({ bps: 1250, settled: 400, outstanding: 0 });
    });

    it.each<[string, RoundStatus]>([
      ['no vendor yet', 'CLOSED_MET'],
      ['still open', 'OPEN'],
      ['cancelled', 'CANCELLED'],
    ])('409 when the round is %s, nothing written', async (_label, status) => {
      const { id } = await mkRound(status, []);
      const res = await setCommission(id, { bps: 1250 }).expect(409);
      expect(res.body.error.code).toBe(ErrorCode.COMMISSION_NOT_ALLOWED);
      expect((await dbRound(id)).commissionBps).toBeNull();
      await prisma.round.delete({ where: { id } });
    });

    it('404 for an unknown round; 400 for an empty body, a bad rate or a bad amount', async () => {
      expect((await setCommission('does-not-exist', { bps: 1250 }).expect(404)).body.error.code).toBe(ErrorCode.NOT_FOUND);
      const { id } = await mkDelivered(800, 4, 1250);
      await setCommission(id, {}).expect(400);
      await call('patch', `/admin/rounds/${id}/commission`).expect(400); // no body at all
      await setCommission(id, { commissionBps: 1000 }).expect(400); // not a field of this body
      for (const [, bps] of BAD_RATES) await setCommission(id, { bps }).expect(400);
      for (const settled of [0, -1, 12.5, '400', 1_000_000_001]) await setCommission(id, { settled }).expect(400);
      expect(await commissionOf(id)).toMatchObject({ bps: 1250, settled: null });
    });

    it('two changes at the same moment both stand (the round row is locked)', async () => {
      const { id } = await mkDelivered(800, 4, 1250);
      for (let i = 1; i <= 5; i += 1) {
        await Promise.all([setCommission(id, { bps: 1000 + i * 50 }).expect(200), setCommission(id, { settled: 100 + i }).expect(200)]);
        expect(await commissionOf(id)).toMatchObject({ bps: 1000 + i * 50, settled: 100 + i });
      }
    });
  });

  describe('GET /admin/reports/commission (AC5)', () => {
    it('adds up the jobs’ own rounded amounts, and leaves out jobs without a rate (AC6)', async () => {
      const before = await report();
      // At 50%: ₹0.5 → 1, ₹0.5 → 1, ₹1.5 → 2. Summed before rounding it would be 2.5 → 3.
      const jobs = [
        await mkDelivered(1, 1, 5000, { commissionSettled: 1, commissionSettledAt: new Date() }),
        await mkDelivered(1, 1, 5000),
        await mkDelivered(3, 1, 5000),
      ];
      const old = await mkDelivered(800, 5, null); // from before this feature
      const after = await report();
      expect(after.totals).toEqual({
        jobs: before.totals.jobs + 3,
        earned: before.totals.earned + 4,
        settled: before.totals.settled + 1,
        outstanding: before.totals.outstanding + 3,
      });
      expect(after.jobsWithoutRate).toBe(before.jobsWithoutRate + 1);
      const onThePages = await Promise.all(jobs.map(async ({ id }) => (await commissionOf(id))?.earned ?? 0));
      expect(onThePages).toEqual([1, 1, 2]);

      // An older job says there is none, and one can be added.
      expect(await commissionOf(old.id)).toMatchObject({ bps: null, earned: 0, expected: 0, outstanding: 0 });
      await setCommission(old.id, { bps: 1000 }).expect(200);
      expect(await commissionOf(old.id)).toMatchObject({ bps: 1000, earned: 400 });
      const added = await report();
      expect(added.jobsWithoutRate).toBe(before.jobsWithoutRate);
      expect(added.totals).toMatchObject({ jobs: after.totals.jobs + 1, earned: after.totals.earned + 400 });
    });

    it('counts a rated job, and only paid units', async () => {
      const before = await report();
      await mkRound(
        'RATED',
        [
          [alice, 4, true],
          [bob, 2, false],
        ],
        { vendorId: usual.id, finalPrice: 800, commissionBps: 1250, deliveredAt: new Date() },
      );
      expect((await report()).totals).toMatchObject({ jobs: before.totals.jobs + 1, earned: before.totals.earned + 400 });
    });

    it('a job that is not delivered yet, or was cancelled, earns nothing (AC7)', async () => {
      const before = await report();
      const { id } = await mkRound('CLOSED_MET', [[alice, 5]]);
      await assign(id, { vendorId: usual.id }).expect(201);
      expect(await commissionOf(id)).toMatchObject({ bps: 1250, expected: 500 });
      expect(await report()).toEqual(before);

      const cancelled = (await call('post', `/admin/rounds/${id}/cancel`, { reason: 'Vendor unavailable' }).expect(201)).body.data as RoundDto;
      expect(cancelled.status).toBe('CANCELLED');
      expect(await commissionOf(id)).toBeNull();
      expect(await report()).toEqual(before);
    });

    it('does not overflow at the largest price', async () => {
      const before = await report();
      const { id } = await mkDelivered(1_000_000, 2_000, 5000);
      expect(await commissionOf(id)).toMatchObject({ earned: 1_000_000_000 });
      expect((await report()).totals.earned).toBe(before.totals.earned + 1_000_000_000);
    });

    it('months are Indian months: 11:30 PM on the last day is still that month', async () => {
      const at = (iso: string, price: number) => mkDelivered(price, 1, 1000, { deliveredAt: new Date(iso) });
      await at('2098-03-31T18:00:00.000Z', 1_000); // 23:30 IST on 31 March
      await at('2098-03-31T18:30:00.000Z', 2_000); // midnight: 1 April in India, 31 March in UTC
      await at('2098-12-31T18:30:00.000Z', 3_000); // 1 January 2099
      const months = (await report()).byMonth;
      expect(months.slice(0, 3)).toEqual([
        { month: '2099-01', jobs: 1, earned: 300, settled: 0, outstanding: 300 },
        { month: '2098-04', jobs: 1, earned: 200, settled: 0, outstanding: 200 },
        { month: '2098-03', jobs: 1, earned: 100, settled: 0, outstanding: 100 },
      ]);
    });

    it('lists the newest 12 months that have a job with a rate', async () => {
      // 13 months, and one more with only a job that has no rate.
      for (let month = 0; month < 13; month += 1) await mkDelivered(100, 1, 1000, { deliveredAt: new Date(Date.UTC(2100, month, 15)) });
      await mkDelivered(100, 1, null, { deliveredAt: new Date(Date.UTC(2101, 5, 15)) });
      const months = (await report()).byMonth.map((row) => row.month);
      expect(months).toHaveLength(12);
      expect(months[0]).toBe('2101-01');
      expect(months[11]).toBe('2100-02');
    });
  });

  describe('GET /admin/reports/commission/by/:group (AC5)', () => {
    let first: Vendor;
    let second: Vendor;
    let unrated: Vendor;

    beforeAll(async () => {
      first = await mkVendor('Rate Group A');
      second = await mkVendor('Rate Group B');
      unrated = await mkVendor('Rate Group C');
      const there = (vendorId: string, bps: number | null, price: number, status: RoundStatus = 'DELIVERED', settled: number | null = null) =>
        mkRound(status, [[dave, 1, true]], {
          societyId: elsewhere.id,
          vendorId,
          finalPrice: price,
          commissionBps: bps,
          commissionSettled: settled,
          deliveredAt: new Date(),
        });
      await there(first.id, 5000, 1); // 1
      await there(first.id, 5000, 3, 'RATED', 1); // 2, of which 1 settled
      await there(first.id, 5000, 999, 'CANCELLED');
      await there(second.id, 1000, 1000); // 100
      await there(second.id, null, 1000);
      await there(unrated.id, null, 1000);
    });

    it('sums each vendor’s and each society’s jobs', async () => {
      const mine = [first.id, second.id, unrated.id];
      expect((await allRows('vendor')).filter((row) => mine.includes(row.id))).toEqual([
        { id: first.id, name: first.name, jobs: 2, earned: 3, settled: 1, outstanding: 2 },
        { id: second.id, name: second.name, jobs: 1, earned: 100, settled: 0, outstanding: 100 },
      ]);
      expect((await allRows('society')).filter((row) => row.id === elsewhere.id)).toEqual([
        { id: elsewhere.id, name: elsewhere.name, jobs: 3, earned: 103, settled: 1, outstanding: 102 },
      ]);
    });

    it('either grouping adds up to the totals', async () => {
      const { totals } = await report();
      for (const group of ['vendor', 'society'] as const) {
        const rows = await allRows(group);
        expect(rows.reduce((sum, row) => sum + row.jobs, 0)).toBe(totals.jobs);
        expect(rows.reduce((sum, row) => sum + row.earned, 0)).toBe(totals.earned);
        expect(rows.reduce((sum, row) => sum + row.outstanding, 0)).toBe(totals.outstanding);
      }
    });

    it('pages by name', async () => {
      const all = await allRows('vendor');
      const at = all.findIndex((row) => row.id === first.id);
      const path = (cursor?: string): string => `/admin/reports/commission/by/vendor?limit=1${cursor ? `&cursor=${cursor}` : ''}`;
      const page = (await call('get', path(all[at - 1]?.id)).expect(200)).body.data as Page<AdminCommissionRow>;
      expect(page).toMatchObject({ items: [{ id: first.id }], nextCursor: first.id, total: all.length });
      const next = (await call('get', path(first.id)).expect(200)).body.data as Page<AdminCommissionRow>;
      expect(next.items).toEqual([expect.objectContaining({ id: second.id, earned: 100 })]);
    });

    it('any other group is a 400', async () => {
      await call('get', '/admin/reports/commission/by/service').expect(400);
      await call('get', '/admin/reports/commission/by/vendorId').expect(400);
    });
  });

  describe('residents (AC8)', () => {
    it('get 403 on every route that has it', async () => {
      const { id } = await mkDelivered(800, 4, 1250);
      await call('patch', `/admin/rounds/${id}/commission`, { bps: 0 }, aliceToken).expect(403);
      await call('get', '/admin/reports/commission', undefined, aliceToken).expect(403);
      await call('get', '/admin/reports/commission/by/vendor', undefined, aliceToken).expect(403);
      await call('get', `/admin/rounds/${id}`, undefined, aliceToken).expect(403);
      await call('get', '/admin/vendors', undefined, aliceToken).expect(403);
      expect((await dbRound(id)).commissionBps).toBe(1250);
    });

    it('never see it in a response or a message', async () => {
      // A job alice was in from start to finish, with a rate and a settlement on it.
      const { id, participants } = await mkRound('CLOSED_MET', [[alice, 4]]);
      await assign(id, { vendorId: usual.id }).expect(201);
      await setPaid(id, participants[0].id, true);
      await call('post', `/admin/rounds/${id}/deliver`).expect(201);
      await setCommission(id, { settled: 400 }).expect(200);
      // And an open one. A real open round has no rate; this one does, so that a leak would show.
      const open = await mkRound('OPEN', [[bob, 2]], { commissionBps: 1250, commissionSettled: 77 });

      const seen: Array<[string, unknown]> = [];
      const asAlice = async (method: Method, path: string, body?: object): Promise<unknown> => {
        const res = await call(method, path, body, aliceToken);
        expect([200, 201]).toContain(res.status);
        seen.push([`${method} ${path}`, res.body]);
        return res.body.data;
      };
      await asAlice('post', `/rounds/${open.id}/join`, { units: 1 });
      await asAlice('patch', `/rounds/${open.id}/join`, { units: 2 });
      await asAlice('put', `/rounds/${id}/rating`, { stars: 5, comment: 'Good' });
      const rounds = (await asAlice('get', '/rounds')) as Page<RoundDto>;
      const mine = (await asAlice('get', '/rounds/mine?limit=50')) as Page<MyRoundDto>;
      await asAlice('get', '/catalog');
      const inbox = (await asAlice('get', '/notifications')) as Page<unknown>;
      await asAlice('get', '/me');

      // The rounds in question really are in what was read.
      expect(rounds.items.map((round) => round.id)).toContain(open.id);
      expect(mine.items.map((round) => round.id)).toEqual(expect.arrayContaining([open.id, id]));
      expect(inbox.items.length).toBeGreaterThan(0);
      for (const [what, body] of seen) {
        expect([what, JSON.stringify(body).match(/commission/i)]).toEqual([what, null]);
      }

      // And every message sent about this suite's rounds.
      const messages = await prisma.notification.findMany({ where: { round: { societyId: society.id } }, select: { type: true, body: true } });
      expect(messages.map((message) => message.type)).toEqual(expect.arrayContaining(['ROUND_JOINED', 'ROUND_ASSIGNED', 'ROUND_DELIVERED']));
      expect(messages.filter((message) => /commission/i.test(message.body))).toEqual([]);
    });
  });
});
