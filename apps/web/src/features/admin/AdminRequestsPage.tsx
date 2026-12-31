import { Link } from 'react-router-dom';
import { Card, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { DataCell, DataRow, DataRows } from '../../components/ui/data-rows';
import { Icon } from '../../components/ui/icon';
import { ShowMore } from '../../components/ui/show-more';
import { Skeleton } from '../../components/ui/skeleton';
import { queryStalled } from '../../lib/offline';
import { AdminLayout } from './AdminLayout';
import { PanelError, RequestsList } from './AdminDashboardPage';
import { openRoundHref } from './adminFormat';
import { useDueCounts } from './useAdmin';

/** FEAT-054: residents whose service is due again, by society and service, most first. Counts, no names. */
function DueNow() {
  const due = useDueCounts();
  const rows = due.data ?? [];
  return (
    <Card data-testid="due-now">
      <CardHeader>
        <CardTitle>Due now</CardTitle>
        <CardDescription>
          Residents whose last service was long enough ago to need the next one, with no group buy open for it
        </CardDescription>
      </CardHeader>
      {due.isLoading && <Skeleton radius="inset" className="h-24" />}
      {!due.isLoading && queryStalled(due) && <PanelError subject="services that are due" onRetry={() => void due.refetch()} />}
      {due.data && rows.length === 0 && (
        <p className="text-caption text-ink-muted">
          Nobody is due right now. To use this, set “Repeat every” on a service under{' '}
          <Link to="/admin/services" className="font-bold text-brand-ink underline">
            Services
          </Link>
          .
        </p>
      )}
      {rows.length > 0 && (
        <>
          <DataRows>
            {rows.map(({ society, service, dueCount }) => (
              <DataRow
                key={`${society.id}:${service.id}`}
                title={service.name}
                meta={society.name}
                data-testid={`due-row-${service.slug}`}
                columns={<DataCell label="Residents due" value={dueCount} />}
                trailing={
                  <Link
                    to={openRoundHref(society.id, service.id)}
                    aria-label={`Open a round of ${service.name} in ${society.name}`}
                    className="inline-flex min-h-touch items-center gap-2 rounded-control px-3 text-meta font-bold text-brand-ink t hover:bg-paper/60 focus-visible:shadow-focus focus-visible:outline-none"
                  >
                    Open a round
                    <Icon name="forward" size={15} strokeWidth={2.2} className="nudge" />
                  </Link>
                }
              />
            ))}
          </DataRows>
          <ShowMore hasMore={due.hasMore} loaded={rows.length} total={due.total} busy={due.loadingMore} onMore={due.loadMore} noun={['row', 'rows']} />
        </>
      )}
    </Card>
  );
}

/** `/admin/requests` (FEAT-041): services residents are asking for, newest first or most asked, then who is due again. */
export function AdminRequestsPage() {
  return (
    <AdminLayout title="Requests" subtitle="Services residents are asking for. Open a round and everyone who asked is told and added with 1 unit.">
      <RequestsList />
      <DueNow />
    </AdminLayout>
  );
}
