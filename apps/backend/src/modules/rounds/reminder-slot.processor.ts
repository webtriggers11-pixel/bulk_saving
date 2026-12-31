import { Processor, WorkerHost } from '@nestjs/bullmq';
import { REMINDER_SLOT_QUEUE } from './reminder-slot.scheduler';
import { type ReminderRun, ReminderSlotService } from './reminder-slot.service';
import { ServiceDueReminderService, type ServiceDueRun } from './service-due-reminder.service';

/**
 * Runs one reminder slot (FEAT-052, ADR-0062), then the day's "due again" messages (FEAT-054,
 * ADR-0064: 10:00 only, and nobody who has a reminder that day). If any society failed, the job throws once all of
 * them have been tried, so BullMQ retries it; the slot's dedupe keys keep the societies that
 * worked from being reminded twice.
 */
@Processor(REMINDER_SLOT_QUEUE)
export class ReminderSlotProcessor extends WorkerHost {
  constructor(
    private readonly reminders: ReminderSlotService,
    private readonly serviceDue: ServiceDueReminderService,
  ) {
    super();
  }

  async process(): Promise<ReminderRun & { dueAgain: ServiceDueRun }> {
    const run = await this.reminders.run();
    const dueAgain = await this.serviceDue.run();
    if (run.failedSocieties + dueAgain.failedSocieties > 0) {
      throw new Error(
        `Reminders failed for ${run.failedSocieties} of the societies, "due again" for ${dueAgain.failedSocieties}; retrying`,
      );
    }
    return { ...run, dueAgain };
  }
}
