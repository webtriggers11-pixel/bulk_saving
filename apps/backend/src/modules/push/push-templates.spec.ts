import { ACCENTS } from '@bulk/shared';
import { NotificationType } from '@prisma/client';
import { headlineFor, pushFor, PUSH_TTL_SECONDS, pushTtlSeconds } from './push-templates';

describe('pushTtlSeconds: how long a phone that is off can still get it (FEAT-052)', () => {
  const at = (time: string) => new Date(`2027-01-05T${time}+05:30`);

  it('a reminder, only until quiet hours begin at 21:00 IST', () => {
    expect(pushTtlSeconds(NotificationType.ROUND_REMINDER, at('19:00:00'))).toBe(2 * 60 * 60);
    expect(pushTtlSeconds(NotificationType.ROUND_REMINDER, at('10:00:00'))).toBe(11 * 60 * 60);
    expect(pushTtlSeconds(NotificationType.ROUND_REMINDER, at('21:00:01'))).toBe(0);
    expect(pushTtlSeconds(NotificationType.SERVICE_DUE, at('10:00:00'))).toBe(11 * 60 * 60);
  });

  const TODAY_ONLY: NotificationType[] = [NotificationType.ROUND_REMINDER, NotificationType.SERVICE_DUE];
  it.each(Object.values(NotificationType).filter((t) => !TODAY_ONLY.includes(t)))('%s, for a day', (type) => {
    expect(pushTtlSeconds(type, at('19:00:00'))).toBe(PUSH_TTL_SECONDS);
  });
});

describe('pushFor (FEAT-020)', () => {
  it.each(Object.values(NotificationType))('%s has its own title, an in-app link and the outbox body', (type) => {
    const { payload, urgency } = pushFor({ type, body: 'Your AC Servicing round is going ahead.', roundId: 'r1' }, 'ocean');
    expect(payload.title.length).toBeGreaterThan(0);
    expect(payload.url).toMatch(/^\/([a-z-]+(\?join=r1)?)?$/);
    expect(payload.body).toBe('Your AC Servicing round is going ahead.');
    expect(payload.tag).toBe('round:r1');
    expect(['normal', 'high']).toContain(urgency);
  });

  it.each([NotificationType.SERVICE_ASK_OPENED, NotificationType.ROUND_OPENED, NotificationType.ROUND_REMINDER])(
    '%s about one round opens that round (FEAT-022, FEAT-052)',
    (type) => {
      expect(pushFor({ type, body: '', roundId: 'r1' }, 'mono').payload.url).toBe('/rounds?join=r1');
    },
  );

  it('a reminder about several rounds opens the list, and has its own tag', () => {
    const { payload } = pushFor({ type: NotificationType.ROUND_REMINDER, body: '', roundId: null }, 'mono');
    expect(payload.url).toBe('/rounds');
    expect(payload.tag).toBe('event:ROUND_REMINDER');
  });

  it('"due again" opens Home, where its card is (FEAT-054)', () => {
    const { payload } = pushFor({ type: NotificationType.SERVICE_DUE, body: '', roundId: null }, 'mono');
    expect(payload).toMatchObject({ url: '/', tag: 'event:SERVICE_DUE' });
  });

  it('other events do not ask the resident to join', () => {
    expect(headlineFor({ type: NotificationType.ROUND_CANCELLED, roundId: 'r1' }).url).toBe('/my-requests');
    expect(headlineFor({ type: NotificationType.ROUND_CLOSING_SOON, roundId: 'r1' }).url).toBe('/rounds');
  });

  it('titles differ per event — a closing reminder does not read like a cancellation', () => {
    const titles = Object.values(NotificationType).map((type) => pushFor({ type, body: '', roundId: null }, 'mono').payload.title);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it.each(ACCENTS)('styles the icon in the device accent (%s)', (accent) => {
    const { payload } = pushFor({ type: NotificationType.ROUND_JOINED, body: '', roundId: null }, accent);
    expect(payload.accent).toBe(accent);
    expect(payload.icon).toBe(`/push/icon-${accent}.png`);
  });
});
