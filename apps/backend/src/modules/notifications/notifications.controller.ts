import { Body, Controller, Get, HttpCode, HttpStatus, Patch, Post, Query, UseGuards } from '@nestjs/common';
import type { AppNotificationDto, NotificationPreferencesDto, Page, UnreadCountDto } from '@bulk/shared';
import { PageQueryDto } from '../../common/pagination';
import { AccessTokenGuard } from '../auth/access-token.guard';
import { type AuthContext, CurrentAuth } from '../auth/auth-context';
import { NotificationInboxService } from './notification-inbox.service';
import { MarkReadDto, UpdateNotificationPreferencesDto } from './notifications.dto';

/**
 * The in-app notification list and the reminder switch (FEAT-052, ADR-0062). For any signed-in
 * user, society member or not; the resident comes from the token, so nobody can name another's.
 */
@Controller('notifications')
@UseGuards(AccessTokenGuard)
export class NotificationsController {
  constructor(private readonly inbox: NotificationInboxService) {}

  @Get()
  list(@CurrentAuth() ctx: AuthContext, @Query() page: PageQueryDto): Promise<Page<AppNotificationDto>> {
    return this.inbox.list(ctx.residentId, page);
  }

  @Get('unread-count')
  unreadCount(@CurrentAuth() ctx: AuthContext): Promise<UnreadCountDto> {
    return this.inbox.unreadCount(ctx.residentId);
  }

  /** Marks what was on screen read, and everything older. Idempotent. */
  @Post('read')
  @HttpCode(HttpStatus.OK)
  markRead(@CurrentAuth() ctx: AuthContext, @Body() dto: MarkReadDto): Promise<UnreadCountDto> {
    return this.inbox.markRead(ctx.residentId, new Date(dto.upTo));
  }

  @Get('preferences')
  preferences(@CurrentAuth() ctx: AuthContext): Promise<NotificationPreferencesDto> {
    return this.inbox.preferences(ctx.residentId);
  }

  @Patch('preferences')
  setPreferences(
    @CurrentAuth() ctx: AuthContext,
    @Body() dto: UpdateNotificationPreferencesDto,
  ): Promise<NotificationPreferencesDto> {
    return this.inbox.setPreferences(ctx.residentId, dto);
  }
}
