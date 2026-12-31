import { Button } from '../../components/ui/button';
import { Icon } from '../../components/ui/icon';
import { Switch } from '../../components/ui/switch';
import { OFFLINE_QUEUED_TEXT } from '../../lib/offline';
import { useNotificationPreferences, useSaveReminders } from './useNotifications';

const TITLE = 'New group buys and reminders';
const LINE =
  "Off: no alerts on your phone for group buys you haven't joined, or when a service is due again. New group buys still show under the bell.";

/**
 * Profile → New group buys and reminders (FEAT-052 AC7). A setting of the PERSON, kept on the
 * server, so it shows whatever this phone's push permission is (the row above it is about that).
 */
export function RemindersRow() {
  const { data, isError, fetchStatus, refetch } = useNotificationPreferences();
  const save = useSaveReminders();
  const known = data !== undefined;
  const loadFailed = !known && isError;

  function line(): string {
    if (save.isPaused) return OFFLINE_QUEUED_TEXT;
    if (save.isError) return "Couldn't change that just now. Please try again.";
    if (!known && fetchStatus === 'paused') return "You're offline. Reconnect to change this.";
    if (loadFailed) return "Couldn't load this setting just now.";
    return LINE;
  }

  return (
    <div className="surface-solid col-span-2 flex min-h-touch items-center gap-4 rounded-card p-[18px]" data-testid="reminders-row">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-control border border-paper/85 bg-gradient-to-br from-brand-light/25 to-brand/5 text-brand-ink">
        <Icon name="users" size={20} strokeWidth={1.8} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-body font-extrabold text-ink">{TITLE}</span>
        <span className="mt-0.5 block text-meta text-ink-muted" aria-live="polite" data-testid="reminders-line">
          {line()}
        </span>
      </span>
      {loadFailed && fetchStatus !== 'paused' ? (
        <Button variant="secondary" size="sm" onClick={() => void refetch()}>
          Retry
        </Button>
      ) : (
        <Switch
          label={TITLE}
          checked={data?.roundReminders ?? false}
          disabled={!known}
          busy={save.isPending}
          onChange={(on) => save.mutate(on)}
        />
      )}
    </div>
  );
}
