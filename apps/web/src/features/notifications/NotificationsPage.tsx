import { Link, useLocation, useNavigate } from 'react-router-dom';
import type { AppNotificationDto } from '@bulk/shared';
import { QueryErrorState } from '../../components/QueryState';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { EmptyState } from '../../components/ui/empty-state';
import { Icon } from '../../components/ui/icon';
import { PageHeader } from '../../components/ui/page-header';
import { ShowMore } from '../../components/ui/show-more';
import { hasRows, queryStalled } from '../../lib/offline';
import { cn } from '../../lib/utils';
import { timeAgo } from '../../lib/time';
import { NotificationsSkeleton } from './NotificationsSkeleton';
import { useNotificationList } from './useNotifications';

/** One message. The whole card is the link; "New" is a word, so the mark is not colour alone. */
function NotificationCard({ item, isNew }: { item: AppNotificationDto; isNew: boolean }) {
  return (
    <Link
      to={item.url}
      data-testid={`notification-${item.id}`}
      className={cn(
        'card-hover press t block rounded-card p-[18px] no-underline focus-visible:shadow-focus focus-visible:outline-none',
        isNew ? 'surface-tint' : 'surface-solid',
      )}
    >
      <span className="flex items-start justify-between gap-3">
        <span className="min-w-0 break-words text-body font-extrabold text-ink">{item.title}</span>
        {isNew && (
          <Badge tone="teal" className="shrink-0" data-testid="new-mark">
            New
          </Badge>
        )}
      </span>
      <span className="mt-1 block break-words text-meta text-ink-muted">{item.body}</span>
      <time dateTime={item.createdAt} className="mt-2 block text-micro text-ink-soft">
        {timeAgo(item.createdAt)}
      </time>
    </Link>
  );
}

/**
 * The person's messages (FEAT-052 AC8), for everyone, including those without push. Opened
 * from the bell. What marks them read, and what stays marked, is in `useNotificationList`.
 */
export function NotificationsPage() {
  const navigate = useNavigate();
  const { key } = useLocation();
  const query = useNotificationList();
  const { data, isLoading, refetch, isNew } = query;
  const failed = queryStalled(query);

  return (
    <main className="mx-auto flex max-w-md flex-col gap-5 p-[22px]">
      <PageHeader
        collapsible
        title="Notifications"
        action={
          // Two screens have the bell, so Back returns to the one it was tapped on. Opened
          // straight from a link there is nothing behind it, and Home is the way out.
          <Button
            variant="secondary"
            size="icon"
            aria-label="Back"
            onClick={() => (key === 'default' ? navigate('/') : navigate(-1))}
          >
            <Icon name="back" size={20} strokeWidth={2.1} />
          </Button>
        }
      />

      {isLoading && <NotificationsSkeleton />}

      {failed && <QueryErrorState subject="notifications" hasData={hasRows(data)} onRetry={() => void refetch()} />}

      {!failed && data && data.length === 0 && (
        <EmptyState
          icon="bell"
          title="No notifications yet"
          description="New group buys and updates on the ones you join will show up here."
          data-testid="notifications-empty"
        />
      )}

      {data && data.length > 0 && (
        <>
          <ul className="stagger flex flex-col gap-3" aria-label="Your notifications">
            {data.map((item) => (
              <li key={item.id}>
                <NotificationCard item={item} isNew={isNew(item)} />
              </li>
            ))}
          </ul>
          <ShowMore
            hasMore={query.hasMore}
            loaded={data.length}
            total={query.total}
            busy={query.loadingMore}
            onMore={query.loadMore}
            noun={['notification', 'notifications']}
          />
        </>
      )}
    </main>
  );
}
