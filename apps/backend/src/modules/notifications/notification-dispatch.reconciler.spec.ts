import { NotificationDispatchReconciler } from './notification-dispatch.reconciler';
import { NOTIFICATION_BATCH, type NotificationsService, type PendingRow } from './notifications.service';

describe('NotificationDispatchReconciler', () => {
  it('finds a lost message behind any number of held ones (FEAT-052 V2)', async () => {
    const rows: PendingRow[] = Array.from({ length: NOTIFICATION_BATCH * 2 + 3 }, (_, i) => ({
      id: `n${i}`,
      createdAt: new Date(i),
    }));
    const lost = `n${NOTIFICATION_BATCH * 2 + 1}`;
    const dispatched: string[] = [];
    const notifications = {
      listPending: async (after?: PendingRow) => {
        const from = after ? rows.findIndex((row) => row.id === after.id) + 1 : 0;
        return rows.slice(from, from + NOTIFICATION_BATCH);
      },
      hasPendingJob: async (id: string) => id !== lost,
      dispatch: async (ids: string[]) => void dispatched.push(...ids),
    };
    const reconciler = new NotificationDispatchReconciler(notifications as unknown as NotificationsService);

    expect(await reconciler.reconcile()).toBe(1);
    expect(dispatched).toEqual([lost]);
  });
});
