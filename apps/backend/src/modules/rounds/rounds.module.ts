import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CatalogModule } from '../catalog/catalog.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { VendorsModule } from '../vendors/vendors.module';
import { AdminDashboardController } from './admin-dashboard.controller';
import { CommissionReportsController } from './commission-reports.controller';
import { CommissionReportsService } from './commission-reports.service';
import { RatingsService } from './ratings.service';
import { ReminderSlotProcessor } from './reminder-slot.processor';
import { REMINDER_SLOT_QUEUE, ReminderSlotScheduler } from './reminder-slot.scheduler';
import { ReminderSlotService } from './reminder-slot.service';
import { RoundCloserProcessor } from './round-closer.processor';
import { RoundClosingReconciler } from './round-closing.reconciler';
import { RoundClosingScheduler, ROUND_CLOSING_QUEUE } from './round-closing.scheduler';
import { RoundNotificationsService } from './round-notifications.service';
import { RoundReminderProcessor } from './round-reminder.processor';
import { RoundReminderScheduler, ROUND_REMINDER_QUEUE } from './round-reminder.scheduler';
import { RoundsAdminController } from './rounds-admin.controller';
import { RoundsAdminService } from './rounds-admin.service';
import { RoundsController } from './rounds.controller';
import { RoundsService } from './rounds.service';
import { ServiceDueReminderService } from './service-due-reminder.service';

/**
 * Rounds domain (FEAT-003 + FEAT-004, ADR-0010/0011): resident-facing view +
 * join/update/leave and the super-admin open/close/cancel API, plus the BullMQ
 * `round-closing` queue that drives the deadline-close state machine. FEAT-005 adds
 * the admin dashboard, cross-society reads and assign / deliver / payment actions
 * (VendorsModule supplies vendor validation on assign). FEAT-006 adds the
 * round-side notification fan-out (`RoundNotificationsService`) and the
 * `round-reminder` queue that nudges participants the day before the deadline;
 * NotificationsModule supplies the outbox those stage into. FEAT-052 (ADR-0062) adds
 * the repeating `reminder-slots` job that reminds residents who have NOT joined; FEAT-054 (ADR-0064)
 * adds "due again" messages to its 10:00 run, with CatalogModule saying who is due. FEAT-056
 * (ADR-0066) adds the commission reports. Imports
 * AuthModule for the shared access-token + roles guards. `RoundsService` owns all
 * count + status mutations; `RoundCloserProcessor` only delegates to it.
 */
@Module({
  imports: [
    AuthModule,
    CatalogModule,
    VendorsModule,
    NotificationsModule,
    BullModule.registerQueue({ name: ROUND_CLOSING_QUEUE }),
    BullModule.registerQueue({ name: ROUND_REMINDER_QUEUE }),
    BullModule.registerQueue({ name: REMINDER_SLOT_QUEUE }),
  ],
  controllers: [RoundsController, RoundsAdminController, AdminDashboardController, CommissionReportsController],
  providers: [
    RoundsService,
    RoundsAdminService,
    CommissionReportsService,
    RatingsService,
    RoundClosingScheduler,
    RoundCloserProcessor,
    RoundClosingReconciler,
    RoundNotificationsService,
    RoundReminderScheduler,
    RoundReminderProcessor,
    ReminderSlotService,
    ReminderSlotScheduler,
    ReminderSlotProcessor,
    ServiceDueReminderService,
  ],
  exports: [
    RoundsService,
    RoundsAdminService,
    RatingsService,
    RoundNotificationsService,
    RoundReminderScheduler,
  ],
})
export class RoundsModule {}
