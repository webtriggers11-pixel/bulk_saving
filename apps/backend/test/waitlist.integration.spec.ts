import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { ErrorCode } from '../src/common/error-codes';
import { WAITLIST_MAX_PER_WINDOW, WaitlistService } from '../src/modules/waitlist/waitlist.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { RedisService } from '../src/redis/redis.service';
import { CapturingChannel, createTestApp, randomInviteCode, randomPhone } from './helpers/test-app';

/** FEAT-057 (ADR-0067): the public sign-up and the admin's view of it. Needs Postgres + Redis. */
describe('Waitlist (integration, needs DB + Redis)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let admin: string;
  let resident: string;
  let societyId: string;
  const budgetKey = WaitlistService.budgetKey('127.0.0.1');
  // Every row this file makes is in a city no other row has, so counts here are its own.
  const city = `Testpur ${Date.now().toString(36)}`;

  const body = (over: Record<string, unknown> = {}) => ({
    name: 'Asha Rao',
    phone: randomPhone(),
    society: 'Green Park',
    city,
    services: ['ac-servicing'],
    committee: false,
    consent: true,
    ...over,
  });
  const join = (payload: Record<string, unknown>) => request(app.getHttpServer()).post('/waitlist').send(payload);
  const get = (path: string, token = admin) => request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${token}`);
  const people = async (query = '') => (await get(`/admin/waitlist?q=${encodeURIComponent(city)}${query}`).expect(200)).body.data;

  beforeAll(async () => {
    app = await createTestApp(new CapturingChannel());
    prisma = app.get(PrismaService);
    redis = app.get(RedisService);
    const society = await prisma.society.create({ data: { name: 'Waitlist Test', city: 'Pune', inviteCode: randomInviteCode() } });
    societyId = society.id;
    const token = async (role: 'SUPER_ADMIN' | 'RESIDENT') => {
      const who = await prisma.resident.create({ data: { societyId, phone: randomPhone(), role, verifiedAt: new Date() } });
      return app.get(JwtService).signAsync({ sub: who.id, societyId, role }, { secret: process.env.JWT_ACCESS_SECRET, expiresIn: 600 });
    };
    admin = await token('SUPER_ADMIN');
    resident = await token('RESIDENT');
  });

  beforeEach(async () => {
    await redis.del(budgetKey);
    await prisma.waitlistEntry.deleteMany({ where: { city: { contains: 'Testpur' } } });
  });

  afterAll(async () => {
    await redis.del(budgetKey);
    await prisma.waitlistEntry.deleteMany({ where: { city: { contains: 'Testpur' } } });
    await prisma.society.delete({ where: { id: societyId } });
    await app.close();
  });

  describe('POST /waitlist', () => {
    it('needs no sign-in, stores the person as written, and says only { joined: true }', async () => {
      const res = await join(body({ name: '  Asha   Rao ', phone: '98765 43210', society: 'Green Park  Society', committee: true, from: 'instagram' })).expect(200);
      expect(res.body).toEqual({ success: true, data: { joined: true } });
      const row = await prisma.waitlistEntry.findFirstOrThrow({ where: { city } });
      expect(row).toMatchObject({
        name: 'Asha Rao',
        phone: '+919876543210',
        societyName: 'Green Park Society',
        services: ['ac-servicing'],
        committee: true,
        source: 'instagram',
      });
      expect(Date.now() - row.consentAt.getTime()).toBeLessThan(60_000);
    });

    it('a second sign-up updates the first, answers the same, and keeps where they first came from', async () => {
      const first = body({ from: 'instagram' });
      await join(first).expect(200);
      const again = await join({ ...first, society: 'green park society', services: ['pest-control', 'pest-control'], committee: true, from: 'poster' }).expect(200);
      expect(again.body.data).toEqual({ joined: true });
      const rows = await prisma.waitlistEntry.findMany({ where: { city } });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ services: ['pest-control'], committee: true, source: 'instagram' });
    });

    it('takes out characters the database cannot hold instead of failing on them (V2)', async () => {
      await join(body({ name: 'A\u0000sha', society: 'Green\u0007 Park \uD800' })).expect(200);
      expect(await prisma.waitlistEntry.findFirstOrThrow({ where: { city } })).toMatchObject({ name: 'A sha', societyName: 'Green Park' });
      await join(body({ name: '\u0000' })).expect(400);
    });

    it('two taps at once are one person', async () => {
      const service = app.get(WaitlistService);
      const one = body();
      await Promise.all(Array.from({ length: 8 }, () => service.join(one, '127.0.0.1')));
      expect(await prisma.waitlistEntry.count({ where: { city } })).toBe(1);
    });

    it('the same person can wait in two societies', async () => {
      const one = body();
      await join(one).expect(200);
      await join({ ...one, society: 'Blue Waters' }).expect(200);
      expect(await prisma.waitlistEntry.count({ where: { city } })).toBe(2);
    });

    it.each([
      ['no consent', { consent: false }, /consent/],
      ['consent left out', { consent: undefined }, /consent/],
      ['consent as text', { consent: 'true' }, /consent/],
      ['a landline', { phone: '02025551234' }, /phone/],
      ['a foreign number', { phone: '+14155550123' }, /phone/],
      ['a blank name', { name: '   ' }, /name/],
      ['a society of dashes', { society: '---' }, /society/],
      ['no city', { city: undefined }, /city/],
      ['a service that is not a slug', { services: ['<b>AC</b>'] }, /services/],
      ['too many services', { services: Array.from({ length: 13 }, (_, i) => `s-${i}`) }, /services/],
      ['services as text', { services: 'ac-servicing' }, /services/],
      ['a source that is not a slug', { from: 'https://x.example/' }, /from/],
    ])('refuses %s, stores nothing and spends no budget', async (_what, over, message) => {
      const res = await join(body(over)).expect(400);
      expect(res.body.error.message).toMatch(message);
      expect(await prisma.waitlistEntry.count({ where: { city } })).toBe(0);
      expect(await redis.get(budgetKey)).toBeNull();
    });

    it('drops fields it does not know', async () => {
      await join(body({ id: 'mine', createdAt: '2020-01-01', societyKey: 'x|y' })).expect(200);
      const row = await prisma.waitlistEntry.findFirstOrThrow({ where: { city } });
      expect(row.id).not.toBe('mine');
      expect(row.societyKey).toMatch(/^greenpark\|testpur/);
      expect(row.createdAt.getFullYear()).toBeGreaterThan(2020);
    });

    it(`after ${WAITLIST_MAX_PER_WINDOW} sign-ups in an hour from one address → 429, nothing stored`, async () => {
      await redis.set(budgetKey, String(WAITLIST_MAX_PER_WINDOW - 1), 'EX', 60);
      await join(body()).expect(200);
      const res = await join(body()).expect(429);
      expect(res.body.error.code).toBe(ErrorCode.WAITLIST_RATE_LIMITED);
      expect(await prisma.waitlistEntry.count({ where: { city } })).toBe(1);
      expect(await redis.ttl(budgetKey)).toBeGreaterThan(0);
    });
  });

  describe('the admin side', () => {
    it.each(['/admin/waitlist', '/admin/waitlist/societies', '/admin/waitlist/summary'])('%s: 401 without a token, 403 for a resident', async (path) => {
      await request(app.getHttpServer()).get(path).expect(401);
      await get(path, resident).expect(403);
    });

    it('DELETE: 401 without a token, 403 for a resident, and the row stays', async () => {
      await join(body()).expect(200);
      const { id } = await prisma.waitlistEntry.findFirstOrThrow({ where: { city } });
      await request(app.getHttpServer()).delete(`/admin/waitlist/${id}`).expect(401);
      await request(app.getHttpServer()).delete(`/admin/waitlist/${id}`).set('Authorization', `Bearer ${resident}`).expect(403);
      expect(await prisma.waitlistEntry.count({ where: { id } })).toBe(1);
    });

    it('lists people newest first, a page at a time, with service names from the catalog', async () => {
      for (const name of ['First', 'Second', 'Third']) await join(body({ name, services: ['ac-servicing', 'other'] })).expect(200);
      const one = await people('&limit=2');
      expect(one.items.map((p: { name: string }) => p.name)).toEqual(['Third', 'Second']);
      expect(one.total).toBe(3);
      const service = await prisma.service.findUnique({ where: { slug: 'ac-servicing' } });
      expect(one.items[0].services).toEqual([service?.name ?? 'Ac servicing', 'Something else']);
      const two = await people(`&limit=2&cursor=${one.nextCursor}`);
      expect(two.items.map((p: { name: string }) => p.name)).toEqual(['First']);
      expect(two.nextCursor).toBeNull();
    });

    it('finds a person by the digits of their number, however they are typed', async () => {
      const phone = randomPhone();
      await join(body({ name: 'Findable', phone })).expect(200);
      await join(body({ name: 'Other' })).expect(200);
      const typed = `${phone.slice(3, 8)} ${phone.slice(8)}`;
      const res = await get(`/admin/waitlist?q=${encodeURIComponent(typed)}`).expect(200);
      expect(res.body.data.items.map((p: { name: string }) => p.name)).toEqual(['Findable']);
    });

    it('counts one society however it is spelt, most people first, and filters by its key', async () => {
      await join(body({ society: 'Blue Waters' })).expect(200);
      await join(body({ society: 'Green Park' })).expect(200);
      await join(body({ society: 'greenpark society', committee: true })).expect(200);
      await join(body({ society: 'Green Park C.H.S.' })).expect(200);

      const all = (await get('/admin/waitlist/societies?limit=50').expect(200)).body.data;
      const ours = all.items.filter((s: { city: string }) => s.city === city);
      expect(ours).toEqual([
        { key: expect.stringMatching(/^greenpark\|/), name: 'Green Park C.H.S.', city, people: 3, committee: 1 },
        { key: expect.stringMatching(/^bluewaters\|/), name: 'Blue Waters', city, people: 1, committee: 0 },
      ]);
      const filtered = (await get(`/admin/waitlist?society=${encodeURIComponent(ours[0].key)}`).expect(200)).body.data;
      expect(filtered.total).toBe(3);
    });

    it('pages societies without repeating or losing one, with the longest names allowed', async () => {
      const long = 'Z'.repeat(80);
      // The ligature unfolds to eighteen letters: its key once grew past what a cursor may hold.
      for (const society of [`${long.slice(0, 79)}1`, `${long.slice(0, 79)}2`, '\uFDFA'.repeat(80), 'Short One']) await join(body({ society })).expect(200);
      const seen: string[] = [];
      let cursor: string | null = null;
      do {
        const query: string = cursor ? `&cursor=${encodeURIComponent(cursor)}` : '';
        const page = (await get(`/admin/waitlist/societies?limit=1${query}`).expect(200)).body.data;
        seen.push(...page.items.map((s: { key: string }) => s.key));
        cursor = page.nextCursor;
      } while (cursor);
      expect(new Set(seen).size).toBe(seen.length);
      const ours = seen.filter((key) => key.includes('testpur'));
      expect(ours).toHaveLength(4);
      for (const key of ours) await get(`/admin/waitlist?society=${encodeURIComponent(key)}`).expect(200);
    });

    it('sums up people, societies, services and where they came from', async () => {
      const before = (await get('/admin/waitlist/summary').expect(200)).body.data;
      const from = `src-${Date.now().toString(36)}`;
      await join(body({ services: ['ac-servicing', 'other'], committee: true, from })).expect(200);
      await join(body({ society: 'Blue Waters', services: ['ac-servicing'], from })).expect(200);
      const after = (await get('/admin/waitlist/summary').expect(200)).body.data;
      expect(after.people - before.people).toBe(2);
      expect(after.societies - before.societies).toBe(2);
      expect(after.committee - before.committee).toBe(1);
      const count = (summary: { services: { slug: string; people: number }[] }, slug: string) =>
        summary.services.find((s) => s.slug === slug)?.people ?? 0;
      expect(count(after, 'ac-servicing') - count(before, 'ac-servicing')).toBe(2);
      expect(count(after, 'other') - count(before, 'other')).toBe(1);
      expect(after.sources).toContainEqual({ from, people: 2 });
    });

    it('removes a person for good; a second try says they are gone', async () => {
      await join(body()).expect(200);
      const { id } = await prisma.waitlistEntry.findFirstOrThrow({ where: { city } });
      const remove = () => request(app.getHttpServer()).delete(`/admin/waitlist/${id}`).set('Authorization', `Bearer ${admin}`);
      await remove().expect(200);
      expect(await prisma.waitlistEntry.count({ where: { id } })).toBe(0);
      await remove().expect(404);
    });
  });
});
