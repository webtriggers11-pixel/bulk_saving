import { INestApplication } from '@nestjs/common';
import type { AppNotificationDto } from '@bulk/shared';
import { NotificationStatus, NotificationType, type Resident, type Society } from '@prisma/client';
import request from 'supertest';
import { AuthService } from '../src/modules/auth/auth.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { CapturingChannel, createTestApp, randomInviteCode, randomPhone } from './helpers/test-app';

/**
 * The in-app notification list and the reminder switch (FEAT-052, ADR-0062): a page of the
 * caller's own messages, an unread count, mark-as-read, and never anybody else's.
 */
describe('In-app notifications API (FEAT-052)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let society: Society;
  let alice: Resident;
  let bob: Resident;
  let platformAdmin: Resident;
  const tokens = new Map<string, string>();

  const call = (method: 'get' | 'post' | 'patch', path: string, as?: Resident) => {
    const req = request(app.getHttpServer())[method](`/notifications${path}`);
    return as ? req.set('Authorization', `Bearer ${tokens.get(as.id)}`) : req;
  };

  /** Rows a minute apart, oldest first. */
  const give = async (resident: Resident, rows: Array<{ type: NotificationType; body: string; status?: NotificationStatus }>) => {
    const start = Date.now() - rows.length * 60_000;
    for (const [i, row] of rows.entries()) {
      await prisma.notification.create({
        data: {
          residentId: resident.id,
          status: NotificationStatus.SENT,
          dedupeKey: `test:${randomInviteCode()}:${randomInviteCode()}`,
          createdAt: new Date(start + i * 60_000),
          ...row,
        },
      });
    }
  };

  beforeAll(async () => {
    app = await createTestApp(new CapturingChannel());
    prisma = app.get(PrismaService);
    society = await prisma.society.create({ data: { name: 'Inbox Society', city: 'Pune', inviteCode: randomInviteCode() } });
    const mk = (data: { societyId: string | null; role?: 'SUPER_ADMIN' }) =>
      prisma.resident.create({ data: { phone: randomPhone(), verifiedAt: new Date(), ...data } });
    alice = await mk({ societyId: society.id });
    bob = await mk({ societyId: society.id });
    platformAdmin = await mk({ societyId: null, role: 'SUPER_ADMIN' });
    for (const r of [alice, bob, platformAdmin]) tokens.set(r.id, (await app.get(AuthService).issueTokens(r)).accessToken);
  });

  beforeEach(async () => {
    await prisma.notification.deleteMany({ where: { residentId: { in: [alice.id, bob.id] } } });
  });

  afterAll(async () => {
    await prisma.society.delete({ where: { id: society.id } });
    await prisma.resident.delete({ where: { id: platformAdmin.id } });
    await app.close();
  });

  it('needs a signed-in user on every route', async () => {
    await call('get', '').expect(401);
    await call('get', '/unread-count').expect(401);
    await call('post', '/read').send({ upTo: new Date().toISOString() }).expect(401);
    await call('get', '/preferences').expect(401);
    await call('patch', '/preferences').send({ roundReminders: false }).expect(401);
  });

  it('lists the caller’s messages, newest first, whatever became of the push or SMS', async () => {
    await give(alice, [
      { type: NotificationType.ROUND_JOINED, body: "BulkSaving: You're in.", status: NotificationStatus.FAILED },
      { type: NotificationType.ROUND_CLOSED_MET, body: 'BulkSaving: Target reached!' },
      { type: NotificationType.ROUND_OPENED, body: 'BulkSaving: A Painting group buy is open.', status: NotificationStatus.PENDING },
    ]);
    const res = await call('get', '', alice).expect(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({ total: 3, nextCursor: null });
    // The push title and link, without the sender's name in front of the body.
    expect(res.body.data.items.map(({ title, body, url }: AppNotificationDto) => ({ title, body, url }))).toEqual([
      { title: 'New group buy 🛒', body: 'A Painting group buy is open.', url: '/rounds' },
      { title: 'It’s going ahead 🎉', body: 'Target reached!', url: '/my-requests' },
      { title: "You're in ✓", body: "You're in.", url: '/rounds' },
    ]);
    expect(Object.keys(res.body.data.items[0]).sort()).toEqual(['body', 'createdAt', 'id', 'readAt', 'title', 'url']);
    expect(res.body.data.items[0].readAt).toBeNull();
  });

  it('pages, and refuses a bad page size', async () => {
    await give(alice, ['1', '2', '3'].map((body) => ({ type: NotificationType.ROUND_DELIVERED, body })));
    const first = (await call('get', '?limit=2', alice).expect(200)).body.data;
    expect(first.items.map((n: AppNotificationDto) => n.body)).toEqual(['3', '2']);
    expect(first.total).toBe(3);
    const second = (await call('get', `?limit=2&cursor=${first.nextCursor}`, alice).expect(200)).body.data;
    expect(second.items.map((n: AppNotificationDto) => n.body)).toEqual(['1']);
    expect(second.nextCursor).toBeNull();
    await call('get', '?limit=0', alice).expect(400);
  });

  /** What the app sends: the time of the newest message it was given. */
  const newestOf = async (resident: Resident): Promise<{ upTo: string }> => ({
    upTo: (await call('get', '', resident).expect(200)).body.data.items[0].createdAt,
  });

  it('reading marks all of the caller’s messages, once, and nobody else’s', async () => {
    const one = [{ type: NotificationType.ROUND_DELIVERED, body: 'x' }];
    await give(alice, [...one, ...one]);
    await give(bob, one);
    expect((await call('get', '/unread-count', alice).expect(200)).body.data).toEqual({ unread: 2 });

    const shown = await newestOf(alice);
    expect((await call('post', '/read', alice).send(shown).expect(200)).body.data).toEqual({ unread: 0 });
    const read = (await call('get', '', alice).expect(200)).body.data.items as AppNotificationDto[];
    expect(read.every((n) => n.readAt !== null)).toBe(true);
    expect((await call('get', '/unread-count', bob).expect(200)).body.data).toEqual({ unread: 1 });

    // Reading again does not move the time it was first read.
    await call('post', '/read', alice).send({ upTo: new Date().toISOString() }).expect(200);
    const again = (await call('get', '', alice).expect(200)).body.data.items as AppNotificationDto[];
    expect(again.map((n) => n.readAt)).toEqual(read.map((n) => n.readAt));
  });

  it('a message that arrived after the list was read stays unread (V2 P2)', async () => {
    await give(alice, [{ type: NotificationType.ROUND_DELIVERED, body: 'on screen' }]);
    const shown = await newestOf(alice);
    await prisma.notification.create({
      data: { residentId: alice.id, type: NotificationType.ROUND_OPENED, body: 'just landed', dedupeKey: `test:${randomInviteCode()}` },
    });
    expect((await call('post', '/read', alice).send(shown).expect(200)).body.data).toEqual({ unread: 1 });
    const [late, seen] = (await call('get', '', alice).expect(200)).body.data.items as AppNotificationDto[];
    expect(late).toMatchObject({ body: 'just landed', readAt: null });
    // Not later than the unread one, or the next visit would call this one new again.
    expect(seen).toMatchObject({ body: 'on screen', readAt: shown.upTo });
  });

  it('refuses to mark read without a usable time, and marks nothing', async () => {
    await give(alice, [{ type: NotificationType.ROUND_DELIVERED, body: 'x' }]);
    for (const body of [{}, { upTo: null }, { upTo: 'yesterday' }, { upTo: '2026-W01-1' }, { upTo: '2026-13-45T00:00:00.000Z' }]) {
      expect((await call('post', '/read', alice).send(body).expect(400)).body.success).toBe(false);
    }
    expect((await call('get', '/unread-count', alice).expect(200)).body.data).toEqual({ unread: 1 });
  });

  it('never shows or changes another resident’s, even when the request names one', async () => {
    await give(bob, [{ type: NotificationType.ROUND_DELIVERED, body: 'for Bob' }]);
    const list = await call('get', `?residentId=${bob.id}`, alice).expect(200);
    expect(list.body.data).toMatchObject({ items: [], total: 0 });
    await call('post', '/read', alice).send({ upTo: new Date().toISOString(), residentId: bob.id }).expect(200);
    expect(await prisma.notification.count({ where: { residentId: bob.id, readAt: null } })).toBe(1);
    await call('patch', '/preferences', alice).send({ roundReminders: false, residentId: bob.id }).expect(200);
    expect(await prisma.resident.findUniqueOrThrow({ where: { id: bob.id } })).toMatchObject({ roundReminders: true });
    await prisma.resident.update({ where: { id: alice.id }, data: { roundReminders: true } });
  });

  it('the reminder switch is on by default, is stored, and takes only true or false (AC7)', async () => {
    expect((await call('get', '/preferences', bob).expect(200)).body.data).toEqual({ roundReminders: true });
    expect((await call('patch', '/preferences', bob).send({ roundReminders: false }).expect(200)).body.data).toEqual({ roundReminders: false });
    expect((await call('get', '/preferences', bob).expect(200)).body.data).toEqual({ roundReminders: false });
    for (const body of [{}, { roundReminders: 'yes' }, { roundReminders: null }]) {
      expect((await call('patch', '/preferences', bob).send(body).expect(400)).body.success).toBe(false);
    }
    await call('patch', '/preferences', bob).send({ roundReminders: true }).expect(200);
  });

  it('works for a platform admin, who belongs to no society', async () => {
    expect((await call('get', '', platformAdmin).expect(200)).body.data.items).toEqual([]);
    expect((await call('get', '/unread-count', platformAdmin).expect(200)).body.data).toEqual({ unread: 0 });
  });
});
