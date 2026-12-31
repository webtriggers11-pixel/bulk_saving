import { Injectable, Logger } from '@nestjs/common';
import { NotificationType, type Prisma } from '@prisma/client';
import { Clock } from '../../common/clock';
import { istDateLabel, istInstant } from '../../common/ist';
import { PrismaService } from '../../prisma/prisma.service';
import { ServiceDueService } from '../catalog/service-due.service';
import { renderNotification } from '../notifications/notification-templates';
import { NotificationsService } from '../notifications/notifications.service';
import { slotAt } from './reminder-slot.rules';
import { ReminderSlotService } from './reminder-slot.service';
import { ROUND_TX_OPTIONS } from './rounds.service';
import { DUE_CATCH_UP_DAYS, DUE_HOUR, dueKey, planDue } from './service-due.rules';

type Tx = Prisma.TransactionClient;

/** What one run did. */
export interface ServiceDueRun {
  told: number;
  failedSocieties: number;
}

/**
 * Tells residents that a service is due again (FEAT-054, ADR-0064), once a day in the 10:00 slot of
 * the reminder job. It lives with the reminders because it must know who gets one that day. The
 * rules are pure functions in `service-due.rules.ts`.
 */
@Injectable()
export class ServiceDueReminderService {
  private readonly logger = new Logger(ServiceDueReminderService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly due: ServiceDueService,
    private readonly reminders: ReminderSlotService,
    private readonly notifications: NotificationsService,
    private readonly clock: Clock,
  ) {}

  /** Each society has its own transaction; one that fails is counted while the rest go on. */
  async run(societyIds?: string[]): Promise<ServiceDueRun> {
    const now = this.clock.now();
    const slot = slotAt(now);
    if (slot?.hour !== DUE_HOUR) return { told: 0, failedSocieties: 0 };
    const societies = await this.prisma.society.findMany({
      where: {
        active: true,
        offerings: { some: { enabled: true, service: { active: true, repeatMonths: { not: null } } } },
        ...(societyIds ? { id: { in: societyIds } } : {}),
      },
      select: { id: true },
    });
    let told = 0;
    let failedSocieties = 0;
    for (const { id } of societies) {
      try {
        const staged = await this.prisma.$transaction((tx) => this.stageFor(tx, id, slot.day, now), ROUND_TX_OPTIONS);
        await this.notifications.dispatch(staged);
        told += staged.length;
      } catch (err) {
        failedSocieties += 1;
        this.logger.error(
          `"Due again" for society ${id} failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
    this.logger.log(`Due again: ${told} resident(s) in ${societies.length} societies, ${failedSocieties} failed`);
    return { told, failedSocieties };
  }

  private async stageFor(tx: Tx, societyId: string, day: number, now: Date): Promise<string[]> {
    // One run at a time per society: two at once could each pick a different service for one person.
    // NO KEY, so nothing that merely refers to the society has to wait.
    await tx.$queryRaw`SELECT "id" FROM "Society" WHERE "id" = ${societyId} FOR NO KEY UPDATE`;
    const due = await this.due.toTell(tx, societyId, istDateLabel(day - DUE_CATCH_UP_DAYS), istDateLabel(day));
    if (due.length === 0) return [];
    const told = await tx.notification.findMany({
      where: { type: NotificationType.SERVICE_DUE, resident: { societyId }, createdAt: { gte: istInstant(day - DUE_CATCH_UP_DAYS) } },
      select: { residentId: true, dedupeKey: true, createdAt: true },
    });
    const today = istInstant(day);
    const plan = planDue({
      due,
      toldBefore: new Set(told.filter((n) => n.createdAt < today).map((n) => n.dedupeKey)),
      toldToday: new Map(told.filter((n) => n.createdAt >= today).map((n) => [n.residentId, n.dedupeKey])),
      reminded: await this.reminders.remindedOn(tx, societyId, day, now),
    });
    return this.notifications.stage(
      tx,
      plan.map((row) => ({
        residentId: row.residentId,
        roundId: null,
        type: NotificationType.SERVICE_DUE,
        dedupeKey: dueKey(row),
        body: renderNotification({ type: NotificationType.SERVICE_DUE, serviceName: row.serviceName, lastDoneAt: row.doneAt }),
        createdAt: now,
      })),
    );
  }
}
