import { NotificationType, RoundStatus } from '@prisma/client';
import { type DeliveryRound, holdUntil, NEVER_BY_SMS, quietUntil, releasedAt, whyNotDelivered } from './notification-delivery';

/** An instant given in Indian time. */
const ist = (local: string): Date => new Date(`${local}+05:30`);

const NIGHT = ist('2027-01-05T22:00:00');
const MORNING = ist('2027-01-06T10:00:00');
const NOON = ist('2027-01-05T12:00:00');
const open = (deadline: Date): DeliveryRound => ({ status: RoundStatus.OPEN, deadline });
const NEXT_WEEK = open(ist('2027-01-12T18:00:00'));
/** Closes at 09:00, before the 10:00 release. */
const EARLY = open(ist('2027-01-06T09:00:00'));

describe('quiet hours, 21:00 to 10:00 IST (FEAT-052)', () => {
  it.each([
    ['20:59:59.999 is still day', '2027-01-05T20:59:59.999', null],
    ['21:00 starts them, until tomorrow', '2027-01-05T21:00:00', '2027-01-06T10:00:00'],
    ['just before midnight, until tomorrow', '2027-01-05T23:59:59.999', '2027-01-06T10:00:00'],
    ['midnight, until TODAY', '2027-01-06T00:00:00', '2027-01-06T10:00:00'],
    ['05:30 (midnight UTC), until today', '2027-01-06T05:30:00', '2027-01-06T10:00:00'],
    ['09:59:59.999 is still quiet', '2027-01-06T09:59:59.999', '2027-01-06T10:00:00'],
    ['10:00 ends them', '2027-01-06T10:00:00', null],
    ['across a year end', '2026-12-31T22:00:00', '2027-01-01T10:00:00'],
  ])('%s', (_name, now, until) => {
    expect(quietUntil(ist(now))).toEqual(until === null ? null : ist(until));
  });

  it('a message staged by day is released at once, one staged at night in the morning', () => {
    expect(releasedAt(NOON)).toEqual(NOON);
    expect(releasedAt(NIGHT)).toEqual(MORNING);
  });
});

describe('holdUntil', () => {
  it.each(Object.values(NotificationType))('%s is never held by day', (type) => {
    expect(holdUntil({ type, round: NEXT_WEEK }, NOON)).toBeNull();
  });

  it.each(Object.values(NotificationType).filter((t) => t !== NotificationType.ROUND_JOINED))(
    '%s waits for 10:00 at night',
    (type) => {
      expect(holdUntil({ type, round: NEXT_WEEK }, NIGHT)).toEqual(MORNING);
      expect(holdUntil({ type, round: null }, NIGHT)).toEqual(MORNING);
    },
  );

  it('ROUND_JOINED answers a tap, so it goes at any hour', () => {
    expect(holdUntil({ type: NotificationType.ROUND_JOINED, round: NEXT_WEEK }, NIGHT)).toBeNull();
  });

  it.each([NotificationType.ROUND_CLOSING_SOON, NotificationType.SERVICE_ASK_OPENED, NotificationType.ROUND_REOPENED])(
    '%s goes out at night if the round closes before morning',
    (type) => {
      expect(holdUntil({ type, round: EARLY }, NIGHT)).toBeNull();
      // At the release itself the round is closing: the same.
      expect(holdUntil({ type, round: open(MORNING) }, NIGHT)).toBeNull();
      expect(holdUntil({ type, round: open(new Date(MORNING.getTime() + 1)) }, NIGHT)).toEqual(MORNING);
    },
  );

  it('news about a round that is over waits, whatever its deadline was', () => {
    const closed: DeliveryRound = { status: RoundStatus.CLOSED_MET, deadline: ist('2027-01-05T21:30:00') };
    expect(holdUntil({ type: NotificationType.ROUND_CLOSED_MET, round: closed }, NIGHT)).toEqual(MORNING);
    expect(holdUntil({ type: NotificationType.ROUND_CANCELLED, round: { ...closed, status: RoundStatus.CANCELLED } }, NIGHT)).toEqual(MORNING);
  });
});

describe('whyNotDelivered', () => {
  /** Sent only to people who are in the round. */
  const TO_PARTICIPANTS: NotificationType[] = [
    NotificationType.SERVICE_ASK_OPENED,
    NotificationType.ROUND_REOPENED,
    NotificationType.ROUND_CLOSING_SOON,
  ];
  const message = (type: NotificationType, over: Partial<Parameters<typeof whyNotDelivered>[0]> = {}) => ({
    type,
    createdAt: NOON,
    round: NEXT_WEEK,
    wantsReminders: true,
    joined: TO_PARTICIPANTS.includes(type),
    active: true,
    ...over,
  });

  it.each(Object.values(NotificationType).filter((t) => t !== NotificationType.ROUND_CANCELLED))(
    '%s about an open round is delivered',
    (type) => {
      expect(whyNotDelivered(message(type), NOON)).toBeNull();
    },
  );

  it.each([
    NotificationType.ROUND_OPENED,
    NotificationType.ROUND_REMINDER,
    NotificationType.SERVICE_ASK_OPENED,
    NotificationType.ROUND_REOPENED,
    NotificationType.ROUND_CLOSING_SOON,
  ])('%s is dropped once the round is not open any more', (type) => {
    const cancelled: DeliveryRound = { status: RoundStatus.CANCELLED, deadline: ist('2027-01-12T18:00:00') };
    expect(whyNotDelivered(message(type, { round: cancelled }), MORNING)).toBe('the round is CANCELLED');
  });

  it('a cancellation is delivered, unless the round was reopened the same night', () => {
    const cancelled: DeliveryRound = { status: RoundStatus.CANCELLED, deadline: ist('2027-01-12T18:00:00') };
    expect(whyNotDelivered(message(NotificationType.ROUND_CANCELLED, { round: cancelled }), MORNING)).toBeNull();
    expect(whyNotDelivered(message(NotificationType.ROUND_CANCELLED), MORNING)).toBe('the round is OPEN');
  });

  it('the reminder switch stops announcements and reminders, and nothing else', () => {
    const stopped = Object.values(NotificationType).filter(
      (type) => type !== NotificationType.ROUND_CANCELLED && whyNotDelivered(message(type, { wantsReminders: false }), NOON) !== null,
    );
    expect(stopped.sort()).toEqual(
      [NotificationType.ROUND_OPENED, NotificationType.ROUND_REMINDER, NotificationType.SERVICE_DUE].sort(),
    );
  });

  it('"due again" is not about a round: as true hours later, not the next day, nor for an account switched off (FEAT-054)', () => {
    const due = (over = {}) => message(NotificationType.SERVICE_DUE, { round: null, joined: false, ...over });
    expect(whyNotDelivered(due(), new Date(NOON.getTime() + 6 * 60 * 60_000))).toBeNull();
    expect(whyNotDelivered(due(), new Date(NOON.getTime() + 22 * 60 * 60_000))).toMatch(/too late/);
    expect(whyNotDelivered(due({ active: false }), NOON)).toMatch(/switched off/);
  });

  it('only what nobody asked for is never sent by SMS', () => {
    expect([...NEVER_BY_SMS].sort()).toEqual(
      [NotificationType.ROUND_OPENED, NotificationType.ROUND_REMINDER, NotificationType.SERVICE_DUE].sort(),
    );
  });

  it('nobody is invited to a round they have joined since', () => {
    expect(whyNotDelivered(message(NotificationType.ROUND_OPENED, { joined: true }), MORNING)).toMatch(/joined/);
    expect(whyNotDelivered(message(NotificationType.ROUND_REMINDER, { joined: true }), NOON)).toMatch(/joined/);
    expect(whyNotDelivered(message(NotificationType.ROUND_CLOSING_SOON, { joined: true }), NOON)).toBeNull();
  });

  it('nobody is told "you’re in" after leaving (V2 P2)', () => {
    for (const type of TO_PARTICIPANTS) {
      expect(whyNotDelivered(message(type, { joined: false }), MORNING)).toBe('the resident has left the round');
    }
  });

  it('someone switched off since is not invited or reminded, but still hears about what they joined', () => {
    expect(whyNotDelivered(message(NotificationType.ROUND_OPENED, { active: false }), MORNING)).toMatch(/switched off/);
    expect(whyNotDelivered(message(NotificationType.ROUND_REMINDER, { active: false }), NOON)).toMatch(/switched off/);
    expect(whyNotDelivered(message(NotificationType.ROUND_ASSIGNED, { active: false }), NOON)).toBeNull();
  });

  it('an announcement at night of a round that closes before morning stays in the app', () => {
    expect(whyNotDelivered(message(NotificationType.ROUND_OPENED, { round: EARLY }), NIGHT)).toMatch(/quiet hours/);
  });

  it('a reminder delivered over an hour late is dropped', () => {
    const at = (minutes: number) => new Date(NOON.getTime() + minutes * 60_000);
    expect(whyNotDelivered(message(NotificationType.ROUND_REMINDER), at(60))).toBeNull();
    expect(whyNotDelivered(message(NotificationType.ROUND_REMINDER), at(61))).toMatch(/too late/);
  });
});
