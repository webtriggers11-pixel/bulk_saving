import { Processor, WorkerHost } from '@nestjs/bullmq';
import { REMINDER_SLOT_QUEUE } from './reminder-slot.scheduler';
import { type ReminderRun, ReminderSlotService } from './reminder-slot.service';

/**
 * Runs one reminder slot (FEAT-052, ADR-0062). If any society failed, the job throws once all of
 * them have been tried, so BullMQ retries it; the slot's dedupe keys keep the societies that
 * worked from being reminded twice.
 */
@Processor(REMINDER_SLOT_QUEUE)
export class ReminderSlotProcessor extends WorkerHost {
  constructor(private readonly reminders: ReminderSlotService) {
    super();
  }

  async process(): Promise<ReminderRun> {
    const run = await this.reminders.run();
    if (run.failedSocieties > 0) {
      throw new Error(`Reminders failed for ${run.failedSocieties} of the societies; retrying`);
    }
    return run;
  }
}
