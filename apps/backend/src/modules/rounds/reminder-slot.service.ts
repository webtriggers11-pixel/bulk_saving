import { Injectable, Logger } from '@nestjs/common';
import { NotificationType, type Prisma, Role, RoundStatus } from '@prisma/client';
import { Clock } from '../../common/clock';
import { istInstant } from '../../common/ist';
import { PrismaService } from '../../prisma/prisma.service';
import { planReminders, pledgeKey, type ReminderSlot, reminderDue, reminderKey, slotAt } from './reminder-slot.rules';
import { RoundNotificationsService } from './round-notifications.service';
import { ROUND_TX_OPTIONS } from './rounds.service';

type Tx = Prisma.TransactionClient;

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
      slot,
    );
    const openRounds = open.map((round) => ({ ...round, announcedAt: reannounced.get(round.id) ?? round.createdAt }));
    if (openRounds.every((round) => reminderDue(round, slot) === null)) return [];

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
        createdAt: { gte: istInstant(slot.day - 1) },
      },
      select: { residentId: true, dedupeKey: true },
    });
    const plan = planReminders({
      slot,
      openRounds,
      residentIds: residents.map((resident) => resident.id),
      joined: new Set(pledges.map((pledge) => pledgeKey(pledge.roundId, pledge.residentId))),
      // This slot's own message does not count: a retried run must reach the same plan, and
      // hand anything the first run left PENDING to the queue again.
      recentlyReminded: new Set(
        recent.filter((n) => n.dedupeKey !== reminderKey(slot, n.residentId)).map((n) => n.residentId),
      ),
    });
    return this.roundNotifications.stageReminders(tx, slot, now, plan);
  }

  /** When each reopened round was last announced (`createdAt` is its first opening). Older than a day: left out. */
  private async reannouncedAt(tx: Tx, societyId: string, roundIds: string[], slot: ReminderSlot): Promise<Map<string, Date>> {
    if (roundIds.length === 0) return new Map();
    const rows = await tx.notification.groupBy({
      by: ['roundId'],
      where: {
        type: NotificationType.ROUND_OPENED,
        roundId: { in: roundIds },
        resident: { societyId },
        createdAt: { gte: istInstant(slot.day - 1) },
      },
      _max: { createdAt: true },
    });
    return new Map(rows.flatMap((row) => (row.roundId && row._max.createdAt ? [[row.roundId, row._max.createdAt] as const] : [])));
  }
}
