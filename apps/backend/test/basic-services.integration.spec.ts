import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { Prisma, Resident, Service, ServiceOffering, Society } from '@prisma/client';
import type { AdminServiceDto, AdminSocietyDetailDto } from '@bulk/shared';
import { PrismaService } from '../src/prisma/prisma.service';
import { AuthService } from '../src/modules/auth/auth.service';
import { BASIC_TX_OPTIONS, lockBasicServices, makeBasic, startWithBasics } from '../src/modules/catalog/basic-services';
import { CatalogAdminService } from '../src/modules/catalog/catalog-admin.service';
import { CapturingChannel, createTestApp, randomInviteCode, randomPhone } from './helpers/test-app';

/**
 * Basic services (FEAT-051, ADR-0061): switching a service to basic offers it in every society
 * with no row for it, a new society starts with every basic service, and an admin's own choice
 * for one society always wins.
 *
 * Switching a service on writes a row into EVERY society in the shared database, so:
 * - every service committed here is INACTIVE. Residents never see one, so another suite's
 *   catalog (catalog.integration.spec asserts its exact slugs) cannot gain it;
 * - each test's services are deleted when it ends, pass or fail, and their rows cascade.
 */
describe('Basic services (integration, needs DB + Redis)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let home: Society;
  let adminToken: string;
  let residentToken: string;
  const societyIds: string[] = [];
  const run = `basic-${randomInviteCode().toLowerCase()}`;

  beforeAll(async () => {
    app = await createTestApp(new CapturingChannel());
    prisma = app.get(PrismaService);
    const auth = app.get(AuthService);
    home = await makeSociety('Home');
    const admin: Resident = await prisma.resident.create({
      data: { societyId: home.id, phone: randomPhone(), role: 'SUPER_ADMIN', verifiedAt: new Date() },
    });
    const resident: Resident = await prisma.resident.create({
      data: { societyId: home.id, phone: randomPhone(), role: 'RESIDENT', verifiedAt: new Date() },
    });
    adminToken = (await auth.issueTokens(admin)).accessToken;
    residentToken = (await auth.issueTokens(resident)).accessToken;
  });

  afterEach(async () => {
    // Under the lock: a society being created elsewhere may have just read these as basic, and
    // deleting them before its rows are inserted would fail that request.
    await prisma.$transaction(async (tx) => {
      await lockBasicServices(tx);
      await tx.service.deleteMany({ where: { slug: { startsWith: `${run}-` } } });
    }, BASIC_TX_OPTIONS);
  });

  afterAll(async () => {
    await prisma.society.deleteMany({ where: { id: { in: societyIds } } });
    await app.close();
  });

  const as = (token: string) => ({
    get: (path: string) => request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${token}`),
    post: (path: string, body: object) => request(app.getHttpServer()).post(path).set('Authorization', `Bearer ${token}`).send(body),
    patch: (path: string, body: object) => request(app.getHttpServer()).patch(path).set('Authorization', `Bearer ${token}`).send(body),
    put: (path: string, body: object) => request(app.getHttpServer()).put(path).set('Authorization', `Bearer ${token}`).send(body),
    delete: (path: string) => request(app.getHttpServer()).delete(path).set('Authorization', `Bearer ${token}`),
  });

  const societyData = (name: string) => ({ name: `${name} ${run}`, city: 'Pune', inviteCode: randomInviteCode() });

  /** A society written straight to the table: it gets no basic service, like one from before FEAT-051. */
  async function makeSociety(name: string): Promise<Society> {
    const society = await prisma.society.create({ data: societyData(name) });
    societyIds.push(society.id);
    return society;
  }

  /** A society created the way an admin creates one. */
  async function createSociety(name: string): Promise<AdminSocietyDetailDto> {
    const res = await as(adminToken)
      .post('/admin/societies', { name: `${name} ${run}`, city: 'Pune', addressLine1: 'Plot 4, Link Road', state: 'Maharashtra', pincode: '411045' })
      .expect(201);
    const society = res.body.data as AdminSocietyDetailDto;
    societyIds.push(society.id);
    return society;
  }

  /** Inactive on purpose: see the header. */
  const makeService = (name: string): Promise<Service> =>
    prisma.service.create({
      data: { name: `${name} ${run}`, slug: `${run}-${name}`, description: 'x', category: 'Utilities', active: false },
    });

  async function setBasic(serviceId: string, basic: boolean): Promise<AdminServiceDto> {
    const res = await as(adminToken).patch(`/admin/services/${serviceId}`, { basic }).expect(200);
    return res.body.data as AdminServiceDto;
  }

  const rowOf = (societyId: string, serviceId: string): Promise<ServiceOffering | null> =>
    prisma.serviceOffering.findUnique({ where: { societyId_serviceId: { societyId, serviceId } } });

  /** Every row of a service, whole: an equal list means nothing was added, removed or rewritten. */
  const rowsOf = (serviceId: string): Promise<ServiceOffering[]> =>
    prisma.serviceOffering.findMany({ where: { serviceId }, orderBy: { id: 'asc' } });

  describe('switching on (AC1, AC2, AC6)', () => {
    it('offers it in every society with no row, and leaves a row that exists exactly as it was', async () => {
      const service = await makeService('spread');
      const fresh = await makeSociety('Fresh');
      const off = await makeSociety('Off');
      const priced = await makeSociety('Priced');
      await prisma.serviceOffering.createMany({
        data: [
          { societyId: off.id, serviceId: service.id, enabled: false, indicativePrice: 500 },
          { societyId: priced.id, serviceId: service.id, enabled: true, indicativePrice: 700 },
        ],
      });
      const before = await rowsOf(service.id);
      expect(before).toHaveLength(2);

      expect(await setBasic(service.id, true)).toMatchObject({ id: service.id, basic: true, societiesWithout: 0 });

      expect(await rowOf(fresh.id, service.id)).toMatchObject({ enabled: true, indicativePrice: null });
      expect(await rowOf(home.id, service.id)).toMatchObject({ enabled: true, indicativePrice: null });
      const kept = await prisma.serviceOffering.findMany({ where: { id: { in: before.map((r) => r.id) } }, orderBy: { id: 'asc' } });
      expect(kept).toEqual(before);
    });

    it('the list says beforehand how many societies will get it; one that turned it off is not among them', async () => {
      const service = await makeService('count');
      const off = await makeSociety('Count Off');
      await prisma.serviceOffering.create({ data: { societyId: off.id, serviceId: service.id, enabled: false } });
      const listed = async (): Promise<AdminServiceDto> => {
        const res = await as(adminToken).get(`/admin/services?q=${service.slug}`).expect(200);
        expect(res.body.data.items).toHaveLength(1);
        return res.body.data.items[0] as AdminServiceDto;
      };

      const promised = await listed();
      expect(promised.basic).toBe(false);
      // At least the home society; the off one has a row, so it is not counted.
      expect(promised.societiesWithout).toBeGreaterThanOrEqual(1);
      expect(promised.societiesWithout).toBe((await prisma.society.count()) - 1);

      await setBasic(service.id, true);
      expect(await rowsOf(service.id)).toHaveLength(1 + promised.societiesWithout);
      expect(await listed()).toMatchObject({ basic: true, societiesWithout: 0 });
    });

    it('switching on a service that is already basic changes nothing', async () => {
      const service = await makeService('again');
      await setBasic(service.id, true);
      const before = await rowsOf(service.id);
      expect(await setBasic(service.id, true)).toMatchObject({ basic: true, societiesWithout: 0 });
      expect(await rowsOf(service.id)).toEqual(before);
    });

    it('another edit leaves basic alone, and offers nothing', async () => {
      const service = await makeService('edit');
      const res = await as(adminToken).patch(`/admin/services/${service.id}`, { description: 'y' }).expect(200);
      expect(res.body.data).toMatchObject({ basic: false, societiesWithout: await prisma.society.count() });
      expect(await rowsOf(service.id)).toEqual([]);
    });

    it('creating a service as basic offers it everywhere at once', async () => {
      // Run and rolled back rather than sent as a POST: a create makes an ACTIVE service, and
      // for as long as it existed every other suite's residents would see it.
      class Undo extends Error {}
      const slug = `${run}-born-basic`;
      await prisma
        .$transaction(async (tx) => {
          const inTx = {
            service: tx.service,
            society: tx.society,
            $transaction: (fn: (inner: Prisma.TransactionClient) => Promise<unknown>) => fn(tx),
          } as unknown as PrismaService;
          const created = await new CatalogAdminService(inTx).createService({
            name: 'Born basic', slug, description: 'x', category: 'Utilities', basic: true,
          });
          expect(created).toMatchObject({ basic: true, active: true, societiesWithout: 0 });
          const offered = await tx.serviceOffering.count({ where: { serviceId: created.id, enabled: true, indicativePrice: null } });
          expect(offered).toBe(await tx.society.count());
          throw new Undo();
        }, BASIC_TX_OPTIONS)
        .catch((err: unknown) => {
          if (!(err instanceof Undo)) throw err;
        });
      expect(await prisma.service.findUnique({ where: { slug } })).toBeNull();
    });

    it('creating a service without it is not basic, and is offered nowhere', async () => {
      const res = await as(adminToken)
        .post('/admin/services', { name: 'Plain', slug: `${run}-plain`, description: 'x', category: 'Utilities' })
        .expect(201);
      const created = res.body.data as AdminServiceDto;
      expect(created).toMatchObject({ basic: false, societiesWithout: await prisma.society.count() });
      expect(await rowsOf(created.id)).toEqual([]);
    });
  });

  describe('a new society (AC3)', () => {
    it('starts with every basic service on, inactive ones included, and with no other', async () => {
      const basic = await makeService('starter');
      const plain = await makeService('extra');
      await setBasic(basic.id, true);

      const society = await createSociety('Newcomer');
      const rows = await prisma.serviceOffering.findMany({
        where: { societyId: society.id, serviceId: { in: [basic.id, plain.id] } },
      });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ serviceId: basic.id, enabled: true, indicativePrice: null });

      // It is still an empty society, so it can still be deleted.
      await as(adminToken).delete(`/admin/societies/${society.id}`).expect(200);
      expect(await rowOf(society.id, basic.id)).toBeNull();
    });
  });

  describe('one society, and switching off (AC4, AC5)', () => {
    it('a society that turned it off stays off when basic is switched off and on again', async () => {
      const service = await makeService('refused');
      const refuser = await makeSociety('Refuser');
      const keeper = await makeSociety('Keeper');
      await setBasic(service.id, true);
      await as(adminToken).put(`/admin/societies/${refuser.id}/offerings/${service.id}`, { enabled: false }).expect(200);

      await setBasic(service.id, false);
      expect((await rowOf(refuser.id, service.id))?.enabled).toBe(false);
      await setBasic(service.id, true);
      expect((await rowOf(refuser.id, service.id))?.enabled).toBe(false);
      expect((await rowOf(keeper.id, service.id))?.enabled).toBe(true);
    });

    it('switching off changes no society; only a new one no longer gets it', async () => {
      const service = await makeService('retired');
      await setBasic(service.id, true);
      const before = await rowsOf(service.id);
      expect(before.length).toBeGreaterThanOrEqual(1);

      expect(await setBasic(service.id, false)).toMatchObject({ basic: false, societiesWithout: 0 });
      expect(await rowsOf(service.id)).toEqual(before);

      const later = await createSociety('Later');
      expect(await rowOf(later.id, service.id)).toBeNull();
    });
  });

  describe('at the same moment', () => {
    /** Until some request waits on a database lock. Fails the test if none ever does. */
    async function untilWaitingOn(event: 'advisory' | 'transactionid'): Promise<void> {
      for (let attempt = 0; attempt < 100; attempt += 1) {
        const [row] = await prisma.$queryRaw<Array<{ n: number }>>`
          SELECT count(*)::int AS n FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock' AND wait_event = ${event}`;
        if (row.n > 0) return;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      throw new Error(`No request ever waited on a lock (${event}).`);
    }

    it('a society created while a service is being switched on still gets it', async () => {
      const service = await makeService('race-on');
      const started: Array<Promise<AdminSocietyDetailDto>> = [];
      await prisma.$transaction(
        (tx) =>
          makeBasic(tx, async () => {
            const updated = await tx.service.update({ where: { id: service.id }, data: { basic: true } });
            started.push(createSociety('Raced'));
            await untilWaitingOn('advisory');
            return updated;
          }),
        BASIC_TX_OPTIONS,
      );
      const [society] = await Promise.all(started);
      expect((await rowOf(society.id, service.id))?.enabled).toBe(true);
    });

    it('a service switched on while a society is being created still reaches it', async () => {
      const service = await makeService('race-new');
      const started: Array<Promise<AdminServiceDto>> = [];
      const society = await prisma.$transaction(
        (tx) =>
          startWithBasics(tx, async () => {
            const created = await tx.society.create({ data: societyData('Half made') });
            started.push(setBasic(service.id, true));
            await untilWaitingOn('advisory');
            return created;
          }),
        BASIC_TX_OPTIONS,
      );
      societyIds.push(society.id);
      await Promise.all(started);
      expect((await rowOf(society.id, service.id))?.enabled).toBe(true);
    });

    it('a society deleted while a service is being switched on is skipped, not a 500', async () => {
      const service = await makeService('race-gone');
      const leaving = await makeSociety('Leaving');
      const started: Array<Promise<AdminServiceDto>> = [];
      await prisma.$transaction(async (tx) => {
        await tx.society.delete({ where: { id: leaving.id } });
        started.push(setBasic(service.id, true));
        await untilWaitingOn('transactionid');
      }, BASIC_TX_OPTIONS);
      const [switched] = await Promise.all(started);
      expect(switched).toMatchObject({ basic: true, societiesWithout: 0 });
      expect((await rowOf(home.id, service.id))?.enabled).toBe(true);
    });
  });

  describe('who and what is refused', () => {
    it('a resident gets 403, and nothing changes', async () => {
      const service = await makeService('guarded');
      await as(residentToken).patch(`/admin/services/${service.id}`, { basic: true }).expect(403);
      await as(residentToken)
        .post('/admin/services', { name: 'Nope', slug: `${run}-nope`, description: 'x', category: 'Utilities', basic: true })
        .expect(403);
      expect((await prisma.service.findUniqueOrThrow({ where: { id: service.id } })).basic).toBe(false);
      expect(await prisma.service.findUnique({ where: { slug: `${run}-nope` } })).toBeNull();
      expect(await rowsOf(service.id)).toEqual([]);
    });

    it('basic must be true or false: anything else is a 400, on create and on update', async () => {
      const service = await makeService('typed');
      for (const basic of ['true', 1, null]) {
        await as(adminToken).patch(`/admin/services/${service.id}`, { basic }).expect(400);
        await as(adminToken)
          .post('/admin/services', { name: 'Typed', slug: `${run}-typed-new`, description: 'x', category: 'Utilities', basic })
          .expect(400);
      }
      expect((await prisma.service.findUniqueOrThrow({ where: { id: service.id } })).basic).toBe(false);
    });

    it('an unknown service is a 404', async () => {
      await as(adminToken).patch('/admin/services/does-not-exist', { basic: true }).expect(404);
    });
  });
});
