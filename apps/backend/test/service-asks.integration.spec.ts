import { INestApplication } from '@nestjs/common';
import { NotificationType, type Resident, type Service, type Society } from '@prisma/client';
import request from 'supertest';
import { AuthService } from '../src/modules/auth/auth.service';
import { RoundNotificationsService } from '../src/modules/rounds/round-notifications.service';
import { RoundsAdminService } from '../src/modules/rounds/rounds-admin.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { CapturingChannel, createTestApp, randomInviteCode, randomPhone } from './helpers/test-app';

/**
 * "Ask for this service" end to end (FEAT-022, ADR-0033), against real Postgres + Redis:
 * asking is idempotent and per society; it is refused while a round is open; opening a
 * round puts exactly the residents who asked in it with one unit (FEAT-050, ADR-0060), tells
 * them and clears their asks, all in one transaction; the admin dashboard lists what is being asked for.
 */
describe('Service asks (FEAT-022)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let sms: CapturingChannel;
  let society: Society;
  let other: Society;
  let service: Service;
  let otherOnly: Service;
  let alice: Resident;
  let bob: Resident;
  let carol: Resident;
  let outsider: Resident;
  let switchedOff: Resident;
  let admin: Resident;
  const tokens: Record<string, string> = {};
  const racedServices: string[] = [];
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const as = (name: string) => ({ Authorization: `Bearer ${tokens[name]}` });
  const http = () => request(app.getHttpServer());

  async function waitFor<T>(read: () => Promise<T>, ok: (v: T) => boolean, ms = 8_000): Promise<T> {
    const until = Date.now() + ms;
    for (;;) {
      const value = await read();
      if (ok(value) || Date.now() > until) return value;
      await new Promise((r) => setTimeout(r, 100));
    }
  }

  beforeAll(async () => {
    sms = new CapturingChannel();
    app = await createTestApp(sms);
    prisma = app.get(PrismaService);
    const auth = app.get(AuthService);
    society = await prisma.society.create({ data: { name: 'Ask Society', city: 'Pune', inviteCode: randomInviteCode() } });
    other = await prisma.society.create({ data: { name: 'Ask Other', city: 'Pune', inviteCode: randomInviteCode() } });
    service = await prisma.service.create({
      data: { name: 'Water Tank Cleaning', slug: `tank-${suffix}`, description: 'x', category: 'Utilities', active: true },
    });
    otherOnly = await prisma.service.create({
      data: { name: 'Other Only', slug: `other-${suffix}`, description: 'x', category: 'Home Care', active: true },
    });
    await prisma.serviceOffering.createMany({
      data: [
        { societyId: society.id, serviceId: service.id, enabled: true },
        { societyId: other.id, serviceId: service.id, enabled: true },
        { societyId: other.id, serviceId: otherOnly.id, enabled: true },
      ],
    });
    const mk = (societyId: string, name: string, role: 'RESIDENT' | 'SUPER_ADMIN' = 'RESIDENT') =>
      prisma.resident.create({ data: { societyId, phone: randomPhone(), name, role, verifiedAt: new Date() } });
    alice = await mk(society.id, 'Alice');
    bob = await mk(society.id, 'Bob');
    carol = await mk(society.id, 'Carol');
    outsider = await mk(other.id, 'Outsider');
    switchedOff = await mk(society.id, 'Switched Off');
    admin = await mk(society.id, 'Admin', 'SUPER_ADMIN');
    for (const [name, r] of Object.entries({ alice, bob, carol, outsider, admin })) {
      tokens[name] = (await auth.issueTokens(r)).accessToken;
    }
  });

  afterAll(async () => {
    await prisma.society.deleteMany({ where: { id: { in: [society.id, other.id] } } });
    await prisma.service.deleteMany({ where: { id: { in: [service.id, otherOnly.id, ...racedServices] } } });
    await app.close();
  });

  const demandIn = async (who: string) => {
    const res = await http().get('/catalog').set(as(who)).expect(200);
    return (res.body.data.items as Array<{ id: string; demand: unknown }>).find((s) => s.id === service.id)?.demand;
  };

  /** What the New round page asks for: who opening a round for this pair would add. */
  const asksFor = async (societyId: string, serviceId: string) =>
    (await http().get('/admin/rounds/asks').query({ societyId, serviceId }).set(as('admin')).expect(200)).body;

  it('asking is idempotent, counted per society, and each resident sees whether they asked', async () => {
    const first = await http().post(`/catalog/${service.id}/ask`).set(as('alice')).expect(200);
    expect(first.body.data).toEqual({ askCount: 1, askedByMe: true });
    await http().post(`/catalog/${service.id}/ask`).set(as('alice')).expect(200); // again: still one
    await http().post(`/catalog/${service.id}/ask`).set(as('bob')).expect(200);

    expect(await demandIn('alice')).toEqual({ askCount: 2, askedByMe: true });
    expect(await demandIn('carol')).toEqual({ askCount: 2, askedByMe: false });
    // The other society offers the same service: its count is its own.
    expect(await demandIn('outsider')).toEqual({ askCount: 0, askedByMe: false });
  });

  it('withdrawing takes back only your own ask', async () => {
    await http().post(`/catalog/${service.id}/ask`).set(as('carol')).expect(200);
    const res = await http().delete(`/catalog/${service.id}/ask`).set(as('carol')).expect(200);
    expect(res.body.data).toEqual({ askCount: 2, askedByMe: false });
  });

  it('a service this society does not offer cannot be asked for (404, like any unknown id)', async () => {
    await http().post(`/catalog/${otherOnly.id}/ask`).set(as('alice')).expect(404);
    await http().post('/catalog/not-a-service/ask').set(as('alice')).expect(404);
  });

  it('the admin dashboard lists what residents are asking for', async () => {
    const res = await http().get('/admin/dashboard').set(as('admin')).expect(200);
    const row = (res.body.data.asks as Array<{ service: { id: string }; society: { id: string }; askCount: number }>).find(
      (a) => a.service.id === service.id && a.society.id === society.id,
    );
    expect(row?.askCount).toBe(2);
  });

  it('the admin can ask who is waiting on one pair (FEAT-050 AC4)', async () => {
    expect((await asksFor(society.id, service.id)).data).toMatchObject({
      society: { id: society.id, name: 'Ask Society' },
      service: { id: service.id, name: 'Water Tank Cleaning' },
      askCount: 2,
    });
    // Nobody asked, or no such pair: null, not a zero and not a 404 (it must not fall into `:id`).
    expect(await asksFor(other.id, service.id)).toEqual({ success: true, data: null });
    expect(await asksFor('nowhere', service.id)).toEqual({ success: true, data: null });
    await http().get('/admin/rounds/asks').query({ societyId: society.id }).set(as('admin')).expect(400);
    await http().get('/admin/rounds/asks').query({ societyId: society.id, serviceId: service.id }).set(as('alice')).expect(403);
  });

  it('if opening fails, nobody is added and every ask survives (FEAT-050 AC7)', async () => {
    const spy = jest.spyOn(app.get(RoundNotificationsService), 'stageAskOpened').mockRejectedValueOnce(new Error('staging failed'));
    await expect(
      app.get(RoundsAdminService).createRound(
        { societyId: society.id, serviceId: service.id, deadline: new Date(Date.now() + 3 * 24 * 3600_000).toISOString(), tiers: [{ threshold: 5, price: 800 }] },
        admin.id,
      ),
    ).rejects.toThrow('staging failed');
    spy.mockRestore();
    expect(await prisma.round.count({ where: { societyId: society.id } })).toBe(0);
    expect(await prisma.roundParticipant.count({ where: { residentId: { in: [alice.id, bob.id] } } })).toBe(0);
    expect(await prisma.serviceAsk.count({ where: { societyId: society.id, serviceId: service.id } })).toBe(2);
  });

  it('opening a round puts the residents who asked in it, tells them, clears their asks, and stops new asks', async () => {
    // FEAT-050 AC6: asked, then switched off. Not added, not told, not counted for the admin.
    await prisma.serviceAsk.create({ data: { residentId: switchedOff.id, societyId: society.id, serviceId: service.id } });
    await prisma.resident.update({ where: { id: switchedOff.id }, data: { active: false } });
    const before = await http().get('/admin/dashboard').set(as('admin')).expect(200);
    expect(
      (before.body.data.asks as Array<{ service: { id: string }; society: { id: string }; askCount: number }>).find(
        (a) => a.service.id === service.id && a.society.id === society.id,
      )?.askCount,
    ).toBe(2);

    // The New round page promises exactly the number that is then added.
    expect((await asksFor(society.id, service.id)).data.askCount).toBe(2);

    // The OTHER society offers the same service and has its own asker: a round opened here
    // must neither tell them nor clear their ask (V2 P2-1).
    await http().post(`/catalog/${service.id}/ask`).set(as('outsider')).expect(200);
    const rounds = app.get(RoundsAdminService);
    const round = await rounds.createRound(
      {
        societyId: society.id,
        serviceId: service.id,
        deadline: new Date(Date.now() + 3 * 24 * 3600_000).toISOString(),
        tiers: [{ threshold: 5, price: 800 }],
      },
      admin.id,
    );

    // FEAT-050 AC1: in with one unit each, and the count is the sum of the pledges.
    expect(round.unitsCount).toBe(2);
    const pledges = await prisma.roundParticipant.findMany({ where: { roundId: round.id }, select: { residentId: true, units: true } });
    expect(pledges.map((p) => p.residentId).sort()).toEqual([alice.id, bob.id].sort());
    expect(pledges.every((p) => p.units === 1)).toBe(true);
    expect((await prisma.round.findUniqueOrThrow({ where: { id: round.id } })).unitsCount).toBe(2);
    // AC2: one message says it all; no separate join confirmation.
    expect(await prisma.notification.count({ where: { roundId: round.id, type: NotificationType.ROUND_JOINED } })).toBe(0);

    const staged = await prisma.notification.findMany({
      where: { roundId: round.id, type: NotificationType.SERVICE_ASK_OPENED },
      select: { residentId: true, body: true },
    });
    expect(staged.map((n) => n.residentId).sort()).toEqual([alice.id, bob.id].sort());
    expect(staged[0].body).toMatch(/You asked, and it is open — you're in the Water Tank Cleaning group buy with 1 unit\. Change it or leave before/);
    expect(await prisma.serviceAsk.count({ where: { societyId: society.id, serviceId: service.id } })).toBe(0);
    expect(await prisma.serviceAsk.count({ where: { residentId: outsider.id, serviceId: service.id } })).toBe(1);
    expect(staged.map((n) => n.residentId)).not.toContain(outsider.id);

    // Delivered through the outbox like any other message.
    await waitFor(async () => sms.messagesTo(alice.phone).length, (n) => n >= 1);
    expect(sms.messagesTo(alice.phone).join(' ')).toMatch(/You asked/);
    expect(sms.messagesTo(carol.phone).join(' ')).not.toMatch(/You asked/);

    // While it is open, ask is the wrong verb: join it.
    const refused = await http().post(`/catalog/${service.id}/ask`).set(as('carol')).expect(409);
    expect(refused.body.error.code).toBe('ROUND_ALREADY_OPEN');

    // The dashboard lists only what an admin can act on: this society's pair has a round
    // open now, so it is gone; the other society's ask is still waiting there.
    const dash = await http().get('/admin/dashboard').set(as('admin')).expect(200);
    const pairs = (dash.body.data.asks as Array<{ service: { id: string }; society: { id: string } }>).filter(
      (a) => a.service.id === service.id,
    );
    expect(pairs.map((a) => a.society.id)).toEqual([other.id]);

    // V2 r2 P2: an ask that slipped in while the round was opening (the READ COMMITTED
    // race the service comment describes) is not shown — that pair has a round open.
    await prisma.serviceAsk.create({ data: { residentId: carol.id, societyId: society.id, serviceId: service.id } });
    expect((await asksFor(society.id, service.id)).data).toBeNull();
    const raced = await http().get('/admin/dashboard').set(as('admin')).expect(200);
    expect(
      (raced.body.data.asks as Array<{ service: { id: string }; society: { id: string } }>).some(
        (a) => a.service.id === service.id && a.society.id === society.id,
      ),
    ).toBe(false);
  });

  it('someone added by asking can change their units and leave, like anyone else (FEAT-050 AC7)', async () => {
    const round = await prisma.round.findFirstOrThrow({ where: { societyId: society.id, serviceId: service.id, status: 'OPEN' } });
    const changed = await http().patch(`/rounds/${round.id}/join`).set(as('alice')).send({ units: 4 }).expect(200);
    expect(changed.body.data).toMatchObject({ unitsCount: 5, myUnits: 4 });
    await http().delete(`/rounds/${round.id}/join`).set(as('alice')).expect(200);
    expect((await prisma.round.findUniqueOrThrow({ where: { id: round.id } })).unitsCount).toBe(1);
    expect(await prisma.roundParticipant.count({ where: { roundId: round.id, residentId: alice.id } })).toBe(0);
  });

  /** A fresh service Alice, Bob and Carol are waiting for, and the call that opens its round. */
  async function askedByThree() {
    const n = racedServices.length;
    const raced = await prisma.service.create({
      data: { name: `Raced ${n}`, slug: `raced-${n}-${suffix}`, description: 'x', category: 'Utilities', active: true },
    });
    racedServices.push(raced.id);
    await prisma.serviceOffering.create({ data: { societyId: society.id, serviceId: raced.id, enabled: true } });
    for (const who of ['alice', 'bob', 'carol']) await http().post(`/catalog/${raced.id}/ask`).set(as(who)).expect(200);
    const deadline = new Date(Date.now() + 3 * 24 * 3600_000).toISOString();
    const openRound = () =>
      app.get(RoundsAdminService).createRound({ societyId: society.id, serviceId: raced.id, deadline, tiers: [{ threshold: 5, price: 800 }] }, admin.id);
    return { raced, openRound };
  }

  it('an ask that is being taken back is waited for, and that resident is not added', async () => {
    const { raced, openRound } = await askedByThree();
    let opening: ReturnType<typeof openRound> | undefined;
    await prisma.$transaction(async (tx) => {
      await tx.serviceAsk.deleteMany({ where: { residentId: alice.id, serviceId: raced.id } });
      opening = openRound();
      // Time for it to get to the asks. Without the lock it would read Alice's, still there for others.
      await new Promise((r) => setTimeout(r, 500));
    });
    const round = await opening!;
    const pledges = await prisma.roundParticipant.findMany({ where: { roundId: round.id } });
    expect(pledges.map((p) => p.residentId).sort()).toEqual([bob.id, carol.id].sort());
    expect(round.unitsCount).toBe(2);
  });

  it('asks taken back while the round opens: the count is the sum of pledges, and no ask is left over', async () => {
    // Five tries, because which request comes first differs from run to run.
    for (let i = 0; i < 5; i += 1) {
      const { raced, openRound } = await askedByThree();
      const [round] = await Promise.all([
        openRound(),
        http().delete(`/catalog/${raced.id}/ask`).set(as('alice')),
        http().delete(`/catalog/${raced.id}/ask`).set(as('bob')),
      ]);

      const stored = await prisma.round.findUniqueOrThrow({ where: { id: round.id }, include: { participants: true } });
      expect(stored.unitsCount).toBe(stored.participants.reduce((sum, p) => sum + p.units, 0));
      expect(stored.participants.map((p) => p.residentId)).toContain(carol.id);
      // One message per person added, and no ask left over from any of the three.
      const told = await prisma.notification.findMany({ where: { roundId: round.id, type: NotificationType.SERVICE_ASK_OPENED } });
      expect(told.map((n) => n.residentId).sort()).toEqual(stored.participants.map((p) => p.residentId).sort());
      expect(await prisma.serviceAsk.count({ where: { serviceId: raced.id } })).toBe(0);
    }
  });

  it('a switched-off society cannot open a group buy, so nobody in it is added or messaged (FEAT-052)', async () => {
    await prisma.society.update({ where: { id: other.id }, data: { active: false } });
    const res = await http()
      .post('/admin/rounds')
      .set(as('admin'))
      .send({ societyId: other.id, serviceId: service.id, deadline: new Date(Date.now() + 3 * 24 * 3600_000).toISOString(), tiers: [{ threshold: 5, price: 800 }] })
      .expect(400);
    expect(res.body.error.message).toContain('switched off');
    expect(await prisma.round.count({ where: { societyId: other.id } })).toBe(0);
    expect(await prisma.serviceAsk.count({ where: { residentId: outsider.id, serviceId: service.id } })).toBe(1);
    // Nor is it on the to-do list, which would offer to open it.
    const waitingThere = async () =>
      ((await http().get('/admin/dashboard').set(as('admin')).expect(200)).body.data.asks as Array<{ society: { id: string } }>).some(
        (a) => a.society.id === other.id,
      );
    expect(await waitingThere()).toBe(false);
    expect((await asksFor(other.id, service.id)).data).toBeNull();
    await prisma.society.update({ where: { id: other.id }, data: { active: true } });
    expect(await waitingThere()).toBe(true);
    expect((await asksFor(other.id, service.id)).data).toMatchObject({ askCount: 1 });
  });

  it('asks for a service the society no longer offers are not on the to-do list (V2 r2 P2)', async () => {
    // `other` still has the outsider's waiting ask; withdraw the offering there.
    await prisma.serviceOffering.updateMany({ where: { societyId: other.id, serviceId: service.id }, data: { enabled: false } });
    const res = await http().get('/admin/dashboard').set(as('admin')).expect(200);
    expect(
      (res.body.data.asks as Array<{ service: { id: string }; society: { id: string } }>).some(
        (a) => a.service.id === service.id && a.society.id === other.id,
      ),
    ).toBe(false);
    expect((await asksFor(other.id, service.id)).data).toBeNull(); // the New round page promises nothing either
    await prisma.serviceOffering.updateMany({ where: { societyId: other.id, serviceId: service.id }, data: { enabled: true } });
  });
});
