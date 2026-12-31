import { Injectable } from '@nestjs/common';
import type {
  AppNotificationDto,
  NotificationPreferencesDto,
  Page,
  PageQuery,
  UnreadCountDto,
} from '@bulk/shared';
import type { Notification } from '@prisma/client';
import { pageArgs, pageOf } from '../../common/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { headlineFor } from '../push/push-templates';
import { withoutSender } from './notification-templates';

/**
 * A resident's own messages, read inside the app (FEAT-052, ADR-0062). Every row of the outbox
 * is listed whatever its delivery status, so people without push are not left out. Title and
 * link come from the push templates: the two can never say different things.
 *
 * Tenancy: `Notification` is scoped through `residentId` (ARCHITECTURE.md), and every method
 * takes the caller's id from the token.
 */
@Injectable()
export class NotificationInboxService {
  constructor(private readonly prisma: PrismaService) {}

  /** Newest first, one page at a time (ADR-0035). */
  async list(residentId: string, page: PageQuery): Promise<Page<AppNotificationDto>> {
    const where = { residentId };
    const [rows, total] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...pageArgs(page),
      }),
      this.prisma.notification.count({ where }),
    ]);
    return pageOf(rows, page, total, toAppNotification);
  }

  async unreadCount(residentId: string): Promise<UnreadCountDto> {
    return { unread: await this.prisma.notification.count({ where: { residentId, readAt: null } }) };
  }

  /**
   * Mark the caller's messages read, up to the newest one they were shown. One that arrived after
   * the list was read stays unread, instead of being marked without ever being on screen.
   *
   * `readAt` becomes that newest message's time, not the clock's. So whatever is still unread is
   * later than every earlier read, which is how the app knows what is new on this visit.
   */
  async markRead(residentId: string, upTo: Date): Promise<UnreadCountDto> {
    await this.prisma.notification.updateMany({
      where: { residentId, readAt: null, createdAt: { lte: upTo } },
      data: { readAt: upTo },
    });
    return this.unreadCount(residentId);
  }

  async preferences(residentId: string): Promise<NotificationPreferencesDto> {
    return this.prisma.resident.findUniqueOrThrow({ where: { id: residentId }, select: { roundReminders: true } });
  }

  async setPreferences(residentId: string, change: NotificationPreferencesDto): Promise<NotificationPreferencesDto> {
    return this.prisma.resident.update({
      where: { id: residentId },
      data: { roundReminders: change.roundReminders },
      select: { roundReminders: true },
    });
  }
}

function toAppNotification(row: Notification): AppNotificationDto {
  return {
    id: row.id,
    ...headlineFor(row),
    body: withoutSender(row.body),
    createdAt: row.createdAt.toISOString(),
    readAt: row.readAt?.toISOString() ?? null,
  };
}
