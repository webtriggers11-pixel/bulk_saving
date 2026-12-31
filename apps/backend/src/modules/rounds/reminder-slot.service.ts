import { Injectable, Logger } from '@nestjs/common';
import { NotificationType, type Prisma, Role, RoundStatus } from '@prisma/client';
import { Clock } from '../../common/clock';
import { istInstant } from '../../common/ist';
import { PrismaService } from '../../prisma/prisma.service';
import { QUIET_FROM_HOUR } from '../notifications/notification-delivery';
import { planReminders, pledgeKey, REMINDER_HOURS, type ReminderHour, type ReminderSlot, reminderDue, reminderKey, slotAt } from './reminder-slot.rules';
import { type NamedRound, RoundNotificationsService } from './round-notifications.service';
import { ROUND_TX_OPTIONS } from './rounds.service';

type Tx = Prisma.TransactionClient;
type ReminderPlan = Array<{ residentId: string; rounds: [NamedRound, ...NamedRound[]] }>;

/** What one run did. `slot` is null when the run came too late for any slot. */
export interface ReminderRun {
  slot: ReminderSlot | null;
  reminded: number;
  failedSocieties: number;
}

/**
 * Reminds residents of open group buys they have not joined (FEAT-052, ADR-0062). The rules are
 * pure functions in `reminder-slot.rules.ts`; this loads what they need, a handful of queries
 * per society and none per resident, and stages the result on the outbox (ADR-0013).
 */
@Injectable()
export class ReminderSlotService {
  private readonly logger = new Logger(ReminderSlotService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly roundNotifications: RoundNotificationsService,
    private readonly clock: Clock,
  ) {}

  /**
   * Run the current slot for every active society with an open round. Each society has its own
   * transaction, and one that fails is logged and counted while the rest go on. `societyIds`
   * limits the run (the specs share a database and pass their own).
   */
  async run(societyIds?: string[]): Promise<ReminderRun> {
    const now = this.clock.now();
    const slot = slotAt(now);
    if (!slot) {
      this.logger.warn('Reminder run skipped: more than an hour after its slot');
      return { slot: null, reminded: 0, failedSocieties: 0 };
    }
    const societies = await this.prisma.round.findMany({
      where: {
        status: RoundStatus.OPEN,
        deadline: { gt: now },
        society: { active: true },
        ...(societyIds ? { societyId: { in: societyIds } } : {}),
      },
      distinct: ['societyId'],
      select: { societyId: true },
    });
    let reminded = 0;
    let failedSocieties = 0;
    for (const { societyId } of societies) {
      try {
        const staged = await this.prisma.$transaction((tx) => this.stageFor(tx, societyId, slot, now), ROUND_TX_OPTIONS);
        await this.roundNotifications.dispatch(staged);
        reminded += staged.length;
      } catch (err) {
        failedSocieties += 1;
        this.logger.error(
          `Reminders for society ${societyId} failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
    this.logger.log(
      `Reminder slot ${slot.hour}:00: ${reminded} resident(s) in ${societies.length} societies, ${failedSocieties} failed`,
    );
    return { slot, reminded, failedSocieties };
  }

  private async stageFor(tx: Tx, societyId: string, slot: ReminderSlot, now: Date): Promise<string[]> {
    const [plan] = await this.plansFor(tx, societyId, slot.day, [slot.hour], now);
    return this.roundNotifications.stageReminders(tx, slot, now, plan);
  }

  /**
   * Everyone who hears about a group buy they are not in on this day, as far as is known now
   * (FEAT-054: they get no "due again" message that day): a reminder planned for any hour, one sent
   * already, even if they have joined since, or a new group buy that quiet hours held until 10:00.
   * It cannot know about a round that opens later in the day, or someone who leaves one.
   */
  async remindedOn(tx: Tx, societyId: string, day: number, now: Date): Promise<Set<string>> {
    const plans = await this.plansFor(tx, societyId, day, REMINDER_HOURS, now);
    const sent = await tx.notification.findMany({
      where: {
        resident: { societyId },
        OR: [
          { type: NotificationType.ROUND_REMINDER, createdAt: { gte: istInstant(day) } },
          { type: NotificationType.ROUND_OPENED, createdAt: { gte: istInstant(day - 1, QUIET_FROM_HOUR) } },
        ],
      },
      select: { residentId: true },
      distinct: ['residentId'],
    });
    return new Set([...plans.flat(), ...sent].map((entry) => entry.residentId));
  }

  /** Who is reminded of what in each of these slots of one day. */
  private async plansFor(tx: Tx, societyId: string, day: number, hours: readonly ReminderHour[], now: Date): Promise<ReminderPlan[]> {
    const slots = hours.map((hour): ReminderSlot => ({ day, hour }));
    const open = await tx.round.findMany({
      where: { societyId, status: RoundStatus.OPEN, deadline: { gt: now } },
      select: {
        id: true,
        createdAt: true,
        deadline: true,
        reopenCount: true,
        service: { select: { name: true, unitLabel: true, unitLabelPlural: true } },
      },
      orderBy: [{ deadline: 'asc' }, { id: 'asc' }],
    });
    const reannounced = await this.reannouncedAt(
      tx,
      societyId,
      open.filter((round) => round.reopenCount > 0).map((round) => round.id),
      day,
    );
    const openRounds = open.map((round) => ({ ...round, announcedAt: reannounced.get(round.id) ?? round.createdAt }));
    if (slots.every((slot) => openRounds.every((round) => reminderDue(round, slot) === null))) return slots.map(() => []);

    const residents = await tx.resident.findMany({
      where: { societyId, active: true, role: Role.RESIDENT, roundReminders: true },
      select: { id: true },
    });
    const pledges = await tx.roundParticipant.findMany({
      where: { roundId: { in: openRounds.map((round) => round.id) } },
      select: { roundId: true, residentId: true },
    });
    const recent = await tx.notification.findMany({
      where: {
        type: NotificationType.ROUND_REMINDER,
        resident: { societyId },
        createdAt: { gte: istInstant(day - 1) },
      },
      select: { residentId: true, dedupeKey: true },
    });
    const residentIds = residents.map((resident) => resident.id);
    const joined = new Set(pledges.map((pledge) => pledgeKey(pledge.roundId, pledge.residentId)));
    return slots.map((slot) =>
      planReminders({
        slot,
        openRounds,
        residentIds,
        joined,
        // This slot's own message does not count: a retried run must reach the same plan, and
        // hand anything the first run left PENDING to the queue again.
        recentlyReminded: new Set(
          recent.filter((n) => n.dedupeKey !== reminderKey(slot, n.residentId)).map((n) => n.residentId),
        ),
      }),
    );
  }

  /** When each reopened round was last announced (`createdAt` is its first opening). Older than a day: left out. */
  private async reannouncedAt(tx: Tx, societyId: string, roundIds: string[], day: number): Promise<Map<string, Date>> {
    if (roundIds.length === 0) return new Map();
    const rows = await tx.notification.groupBy({
      by: ['roundId'],
      where: {
        type: NotificationType.ROUND_OPENED,
        roundId: { in: roundIds },
        resident: { societyId },
        createdAt: { gte: istInstant(day - 1) },
      },
      _max: { createdAt: true },
    });
    return new Map(rows.flatMap((row) => (row.roundId && row._max.createdAt ? [[row.roundId, row._max.createdAt] as const] : [])));
  }
}
