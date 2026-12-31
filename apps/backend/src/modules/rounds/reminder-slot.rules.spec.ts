import { istDateLabel, istDay, istInstant } from '../../common/ist';
import {
  closingSoonAt,
  planReminders,
  pledgeKey,
  REMINDER_HOURS,
  reminderDue,
  reminderKey,
  type ReminderRound,
  slotAt,
} from './reminder-slot.rules';

/** An instant given in Indian time. */
const ist = (local: string): Date => new Date(`${local}+05:30`);

const round = (createdAt: string, deadline: string, announcedAt = createdAt): ReminderRound => ({
  id: 'r1',
  createdAt: ist(createdAt),
  deadline: ist(deadline),
  announcedAt: ist(announcedAt),
});

/** Every slot at which this round is due, as `date hour`, from its first day to its last. */
function schedule(r: ReminderRound): string[] {
  const out: string[] = [];
  for (let day = istDay(r.createdAt); day <= istDay(r.deadline) + 1; day += 1) {
    for (const hour of REMINDER_HOURS) {
      if (reminderDue(r, { day, hour })) out.push(`${istDateLabel(day)} ${hour}`);
    }
  }
  return out;
}

describe('IST dates', () => {
  it('the date changes at midnight in India (18:30 UTC), not at midnight UTC', () => {
    const day = istDay(new Date('2027-01-05T18:29:59.999Z'));
    expect(istDateLabel(day)).toBe('2027-01-05');
    expect(istDay(new Date('2027-01-05T18:30:00.000Z'))).toBe(day + 1);
    expect(istDay(new Date('2027-01-06T00:00:00.000Z'))).toBe(day + 1);
    expect(istInstant(day + 1)).toEqual(new Date('2027-01-05T18:30:00.000Z'));
    expect(istInstant(day, 10)).toEqual(ist('2027-01-05T10:00:00'));
  });
});

describe('slotAt', () => {
  it.each([
    ['on the hour', '2027-01-05T10:00:00', 10],
    ['a retry some minutes later', '2027-01-05T13:07:00', 13],
    ['exactly an hour late', '2027-01-05T19:00:00', 19],
    ['60 minutes late is the limit', '2027-01-05T20:00:00', 19],
    ['a little early (another server’s clock)', '2027-01-05T09:59:57', 10],
  ])('%s', (_name, now, hour) => {
    expect(slotAt(ist(now))).toEqual({ day: istDay(ist(now)), hour });
  });

  it.each(['2027-01-05T09:59:00', '2027-01-05T11:00:01', '2027-01-05T14:00:01', '2027-01-05T20:00:01', '2027-01-05T00:00:00'])(
    '%s belongs to no slot',
    (now) => {
      expect(slotAt(ist(now))).toBeNull();
    },
  );

  it('the dedupe key is the slot’s date, hour and resident', () => {
    expect(reminderKey(slotAt(ist('2027-01-05T10:00:00'))!, 'res1')).toBe('ROUND_REMINDER:2027-01-05:10:res1');
  });
});

describe('reminderDue', () => {
  it('a 7-day round: day 2, day 4, and twice on day 6 (after the announcement on day 0)', () => {
    expect(schedule(round('2027-01-01T12:00:00', '2027-01-08T18:00:00'))).toEqual([
      '2027-01-03 10',
      '2027-01-05 13',
      '2027-01-07 10',
      '2027-01-07 19',
    ]);
  });

  it('a month-long round: every second day, the hour rotating, then the day before it closes', () => {
    const slots = schedule(round('2027-01-01T12:00:00', '2027-01-31T18:00:00'));
    expect(slots.slice(0, 4)).toEqual(['2027-01-03 10', '2027-01-05 13', '2027-01-07 19', '2027-01-09 10']);
    // Day 28 is E-2: left out, so the last two are the pair on E-1.
    expect(slots.slice(-3)).toEqual(['2027-01-27 10', '2027-01-30 10', '2027-01-30 19']);
    expect(slots).toHaveLength(13 + 2);
  });

  it('nothing on the day it closes, nor two days before', () => {
    // An 8-day round: day 6 is even, but it is E-2.
    const slots = schedule(round('2027-01-01T12:00:00', '2027-01-09T18:00:00'));
    expect(slots).toEqual(['2027-01-03 10', '2027-01-05 13', '2027-01-08 10', '2027-01-08 19']);
  });

  it('counts IST dates: opened just before or just after midnight is a different day 0', () => {
    expect(schedule(round('2027-01-01T23:59:00', '2027-01-08T18:00:00'))[0]).toBe('2027-01-03 10');
    expect(schedule(round('2027-01-02T00:01:00', '2027-01-08T18:00:00'))[0]).toBe('2027-01-04 10');
  });

  it('a deadline just after midnight: the day before is the evening it really closes', () => {
    expect(schedule(round('2027-01-01T12:00:00', '2027-01-04T00:15:00'))).toEqual(['2027-01-03 10', '2027-01-03 19']);
    expect(schedule(round('2027-01-01T12:00:00', '2027-01-03T23:45:00'))).toEqual(['2027-01-02 10', '2027-01-02 19']);
  });

  it('deadline tomorrow: only the slots three hours or more after the announcement', () => {
    expect(schedule(round('2027-01-05T06:30:00', '2027-01-06T18:00:00'))).toEqual(['2027-01-05 19']);
    expect(schedule(round('2027-01-05T16:00:00', '2027-01-06T18:00:00'))).toEqual(['2027-01-05 19']);
    expect(schedule(round('2027-01-05T16:00:01', '2027-01-06T18:00:00'))).toEqual([]);
    expect(schedule(round('2027-01-05T08:00:00', '2027-01-05T20:00:00'))).toEqual([]);
  });

  it('announced overnight: the gap counts from 10:00, when phones got it', () => {
    // Opened at 23:00 and closing the day after next: 10:00 would arrive with the announcement.
    expect(schedule(round('2027-01-04T23:00:00', '2027-01-06T18:00:00'))).toEqual(['2027-01-05 19']);
  });

  it('a reopened round waits after its LAST announcement, and keeps counting from its first opening', () => {
    const reopened = round('2027-01-01T12:00:00', '2027-01-08T18:00:00', '2027-01-07T09:30:00');
    expect(reminderDue(reopened, slotAt(ist('2027-01-07T10:00:00'))!)).toBeNull();
    expect(reminderDue(reopened, slotAt(ist('2027-01-07T19:00:00'))!)).toBe('last-day');
  });
});

describe('planReminders', () => {
  const lastDay: ReminderRound = { ...round('2027-01-01T12:00:00', '2027-01-06T18:00:00'), id: 'last' };
  const regular: ReminderRound = { ...round('2027-01-03T12:00:00', '2027-01-20T18:00:00'), id: 'regular' };
  const quiet: ReminderRound = { ...round('2027-01-04T12:00:00', '2027-01-25T18:00:00'), id: 'quiet' };
  const slot = slotAt(ist('2027-01-05T10:00:00'))!;
  const plan = (openRounds: ReminderRound[], joined: string[] = [], recent: string[] = []) =>
    planReminders({
      slot,
      openRounds,
      residentIds: ['a', 'b'],
      joined: new Set(joined),
      recentlyReminded: new Set(recent),
    }).map((p) => [p.residentId, p.rounds.map((r) => r.id)]);

  it('the fixtures are what they say', () => {
    expect([lastDay, regular, quiet].map((r) => reminderDue(r, slot))).toEqual(['last-day', 'regular', null]);
  });

  it('one message per person, naming every open round they have not joined, in the order given', () => {
    expect(plan([lastDay, regular, quiet])).toEqual([
      ['a', ['last', 'regular', 'quiet']],
      ['b', ['last', 'regular', 'quiet']],
    ]);
  });

  it('a joined round is neither named nor a reason to write', () => {
    expect(plan([lastDay, quiet], [pledgeKey('last', 'a')])).toEqual([['b', ['last', 'quiet']]]);
    expect(plan([lastDay], [pledgeKey('last', 'a'), pledgeKey('last', 'b')])).toEqual([]);
  });

  it('someone reminded today or yesterday gets only a last-day reminder', () => {
    expect(plan([regular, quiet], [], ['a'])).toEqual([['b', ['regular', 'quiet']]]);
    expect(plan([lastDay, regular], [], ['a'])).toEqual([
      ['a', ['last', 'regular']],
      ['b', ['last', 'regular']],
    ]);
  });

  it('nothing due, nobody is written to', () => {
    expect(plan([quiet])).toEqual([]);
    expect(plan([])).toEqual([]);
  });
});

describe('closingSoonAt', () => {
  it.each([
    ['an evening deadline', '2027-01-08T18:00:00', '2027-01-07T10:00:00'],
    ['just after midnight', '2027-01-08T00:00:00', '2027-01-07T10:00:00'],
    ['just before midnight', '2027-01-07T23:59:59', '2027-01-06T10:00:00'],
    ['the first of a month', '2027-03-01T09:00:00', '2027-02-28T10:00:00'],
  ])('%s: 10:00 IST the calendar day before', (_name, deadline, at) => {
    expect(closingSoonAt(ist(deadline))).toEqual(ist(at));
  });
});
