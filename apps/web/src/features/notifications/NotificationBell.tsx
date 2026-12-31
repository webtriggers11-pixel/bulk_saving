import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/button';
import { Icon } from '../../components/ui/icon';
import { useUnreadCount } from './useNotifications';

/** Past this the badge says "9+"; the accessible name keeps the real number. */
const BADGE_MAX = 9;

/**
 * The way into the messages (FEAT-052), in the header of Home and Group buys. A count that
 * could not be loaded shows as no number: a missing badge is not worth an error.
 */
export function NotificationBell() {
  const navigate = useNavigate();
  const { data } = useUnreadCount();
  const unread = data?.unread ?? 0;
  return (
    <span className="relative shrink-0">
      <Button
        variant="secondary"
        size="icon"
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
        onClick={() => navigate('/notifications')}
      >
        <Icon name="bell" size={20} strokeWidth={1.9} />
      </Button>
      {/* Beside the button, not in it: the button clips its ripple, and would clip this too. */}
      {unread > 0 && (
        <span
          aria-hidden="true"
          data-testid="unread-badge"
          className="num pointer-events-none absolute -top-1.5 right-0.5 flex h-5 min-w-[1.5rem] items-center justify-center rounded-full border border-paper/85 bg-brand px-1.5 text-[10.5px] font-extrabold leading-none text-on-fill"
        >
          {unread > BADGE_MAX ? `${BADGE_MAX}+` : unread}
        </span>
      )}
    </span>
  );
}
