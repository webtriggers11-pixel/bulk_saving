import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { NOTIFICATION_BATCH, NotificationsService, type PendingRow } from './notifications.service';

/**
 * Safety net for the outbox (FEAT-006, ADR-0013). Staging is transactional but
 * dispatch is best-effort, so a Redis outage (or a crash between commit and
 * dispatch) can leave a committed row PENDING with no job. On boot, every such
 * row is re-dispatched. Dispatch is idempotent on `jobId`, and the processor
 * skips rows that are no longer PENDING, so this can never double-send.
 *
 * Skipped under Jest (NODE_ENV=test): parallel test apps share one DB and would
 * otherwise dispatch each other's fixture rows. Tests call {@link reconcile}
 * directly with their own ids.
 */
@Injectable()
export class NotificationDispatchReconciler implements OnApplicationBootstrap {
  private readonly logger = new Logger(NotificationDispatchReconciler.name);

  constructor(private readonly notifications: NotificationsService) {}

  async onApplicationBootstrap(): Promise<void> {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    try {
      const count = await this.reconcile();
      if (count > 0) {
        this.logger.log(`Re-dispatched ${count} PENDING notification(s) with no job`);
      }
      const stale = await this.notifications.countStalePending();
      if (stale > 0) {
        this.logger.warn(
          `${stale} PENDING notification(s) are too old to send and were skipped — ` +
            `they are recorded but were never delivered`,
        );
      }
    } catch (err) {
      // Never block boot on the safety net; the next boot retries.
      this.logger.error(
        `Notification dispatch reconciliation failed: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }

  /**
   * Re-dispatch PENDING rows that have no live job. Pass `ids` to scope it (the
   * tests do); otherwise every PENDING row is considered, a page at a time. There is no
   * cap: a whole society's messages held overnight all have a job, and would fill any
   * fixed scan and hide the ones that lost theirs (FEAT-052 V2). Returns how many were
   * re-dispatched.
   */
  async reconcile(ids?: string[]): Promise<number> {
    if (ids) return this.redispatch(ids);
    let redispatched = 0;
    let last: PendingRow | undefined;
    for (;;) {
      const page = await this.notifications.listPending(last);
      redispatched += await this.redispatch(page.map((row) => row.id));
      if (page.length < NOTIFICATION_BATCH) return redispatched;
      last = page[page.length - 1];
    }
  }

  /** Queue the ones without a live job; returns how many. */
  private async redispatch(ids: string[]): Promise<number> {
    const live = await Promise.all(ids.map((id) => this.notifications.hasPendingJob(id)));
    const orphaned = ids.filter((_id, i) => !live[i]);
    await this.notifications.dispatch(orphaned);
    return orphaned.length;
  }
}
