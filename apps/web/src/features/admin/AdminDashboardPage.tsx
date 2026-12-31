import { Link, useSearchParams, Navigate, useLocation } from 'react-router-dom';
import type { AdminRoundsQuery, AdminServiceAsk, RoundStatus } from '@bulk/shared';
import { Button } from '../../components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { DataCell, DataRow, DataRows } from '../../components/ui/data-rows';
import { EmptyState } from '../../components/ui/empty-state';
import { FilterChips } from '../../components/ui/filter-chips';
import { ResultSummary } from '../../components/ui/result-summary';
import { SearchField } from '../../components/ui/search-field';
import { Field } from '../../components/ui/field';
import { Icon } from '../../components/ui/icon';
import { Select } from '../../components/ui/select';
import { Skeleton, SkeletonScreen } from '../../components/ui/skeleton';
import { StatCard } from '../../components/ui/stat';
import { AdminLayout } from './AdminLayout';
import { SocietySelect } from './SocietySelect';
import { AdminOverview } from './AdminOverview';
import { STATUS_LABELS, STATUS_ORDER, errorMessage, formatDateTime, formatRupees, isRecent, openRoundHref } from './adminFormat';
import { timeAgo } from '../../lib/time';
import { Badge } from '../../components/ui/badge';
import { StatusBadge } from './StatusBadge';
import { useAdminDashboard, useAdminDemand, useAdminRounds } from './useAdmin';
import { useDebouncedSearch, useUrlFilters } from '../../lib/filters';
import { queryStalled } from '../../lib/offline';
import { ShowMore } from '../../components/ui/show-more';
import { CATEGORY_FILTER_OPTIONS, isListedCategory } from '../../lib/categories';
import { formatUnits } from '../../lib/units';

/** Statuses where the admin has work to do; their tiles are highlighted. */
const ACTION_STATUSES: RoundStatus[] = ['CLOSED_MET', 'ASSIGNED'];

/** Narrow a select value to a RoundStatus ('' means "All"). */
function toStatus(value: string): RoundStatus | undefined {
  return STATUS_ORDER.find((status) => status === value);
}

/** The one failure message both panels show, with the retry that goes with it. */
export function PanelError({ subject, onRetry }: { subject: string; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="animate-rise flex flex-col items-start gap-3 rounded-inset border border-paper/55 bg-danger-ink/10 px-4 py-4 text-danger-ink shadow-hairline"
    >
      <p className="flex gap-2.5 text-meta font-bold">
        <Icon name="alert" size={18} strokeWidth={2} />
        We couldn&apos;t load the {subject}. Please try again.
      </p>
      <Button variant="secondary" size="sm" onClick={onRetry}>
        <Icon name="refresh" size={16} strokeWidth={2.1} />
        Retry
      </Button>
    </div>
  );
}

/** FEAT-037: a recent request's row. Drawn with ::before (an amber bar and wash), because the
 * active look's `.surface-solid` background rules outrank utility classes on the row itself. */
// V2 P2-2: `isolate` + `before:-z-10` put the wash above the row's surface but BEHIND its text.
const RECENT_ROW =
  'relative isolate overflow-hidden before:-z-10 before:pointer-events-none before:absolute before:inset-0 before:border-l-4 before:border-amber-ink before:bg-amber-ink/10 before:content-[""]';

const ASK_SORTS = [
  { value: '', label: 'Newest first' },
  { value: 'most', label: 'Most asked' },
];

/**
 * "Residents are asking for" (FEAT-022; BUG-029; FEAT-037). Newest first by default (the
 * server's order) or most asked, kept in the URL. Requests from the last 24 h are tinted
 * and marked New; the single newest one says Newest.
 */
function AsksCard({ asks, mostAsked }: { asks: AdminServiceAsk[]; mostAsked: AdminServiceAsk[] }) {
  const [params, setParams] = useSearchParams();
  const sort = params.get('asks') === 'most' ? 'most' : '';
  const keyOf = (a: AdminServiceAsk) => `${a.society.id}:${a.service.id}`;
  // The newest across both lists (ties: the first seen, i.e. the server's newest-first order).
  const newest = [...asks, ...mostAsked].reduce<AdminServiceAsk | undefined>((best, a) => (!best || a.latest > best.latest ? a : best), undefined);
  const newestKey = newest ? keyOf(newest) : undefined;
  // FEAT-037 V2 P2-1: the server ranks "Most asked" over every waiting request, not just these 20.
  const rows = sort === 'most' ? mostAsked : asks;
  return (
    <Card data-testid="asks" id="asks">
      <CardHeader>
        <CardTitle>Residents are asking for</CardTitle>
        <CardDescription>
          Services with no open round that residents want. Open one and everyone who asked is told and added with 1 unit
        </CardDescription>
      </CardHeader>
      {asks.length === 0 ? (
        <p className="text-caption text-ink-muted">Nobody is waiting on a service right now.</p>
      ) : (
        <>
          <div className="mb-3">
            <FilterChips
              label="Sort requests"
              options={ASK_SORTS}
              value={sort}
              onChange={(next) =>
                setParams(
                  (current) => {
                    const updated = new URLSearchParams(current);
                    if (next) updated.set('asks', next);
                    else updated.delete('asks');
                    return updated;
                  },
                  { replace: true },
                )
              }
            />
          </div>
          <DataRows>
            {rows.map((ask) => {
              const recent = isRecent(ask.latest);
              const isNewest = keyOf(ask) === newestKey;
              return (
                <DataRow
                  key={keyOf(ask)}
                  className={recent ? RECENT_ROW : undefined}
                  title={
                    <span className="flex flex-wrap items-center gap-2">
                      {ask.service.name}
                      {recent && (
                        <Badge tone="amber" data-testid="ask-new">
                          {isNewest ? 'Newest' : 'New'}
                        </Badge>
                      )}
                    </span>
                  }
                  meta={`${ask.society.name} · latest ${timeAgo(ask.latest)} · waiting since ${formatDateTime(ask.since)}`}
                  data-testid={`ask-row-${ask.service.slug}`}
                  columns={<DataCell label="Residents asking" value={ask.askCount} />}
                  trailing={
                    <Link
                      to={openRoundHref(ask.society.id, ask.service.id)}
                      className="inline-flex min-h-touch items-center gap-2 rounded-control px-3 text-meta font-bold text-brand-ink t hover:bg-paper/60 focus-visible:shadow-focus focus-visible:outline-none"
                    >
                      Open a round
                      <Icon name="forward" size={15} strokeWidth={2.2} className="nudge" />
                    </Link>
                  }
                />
              );
            })}
          </DataRows>
        </>
      )}
    </Card>
  );
}

/** Status tiles, demand by society and payment totals from GET /admin/dashboard. */
/** FEAT-041: the lifecycle at a glance on the dashboard; each tile opens the Rounds page filtered. */
export function DashboardSummary() {
  const dashboard = useAdminDashboard();
  const { data, isLoading, refetch } = dashboard;
  // BUG-004: offline pauses rather than errors, so gate on both.
  const isError = queryStalled(dashboard);

  if (isLoading) {
    return (
      <SkeletonScreen label="Loading dashboard…" testId="dashboard-skeleton" className="flex flex-col gap-6">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {STATUS_ORDER.map((status, index) => (
            <div key={status} className="surface-solid rounded-tile p-4">
              <Skeleton className="h-2.5 w-3/4" delay={(index % 4) as 0 | 1 | 2 | 3} />
              <Skeleton className="mt-3 h-6 w-1/3" delay={2} />
            </div>
          ))}
        </div>
      </SkeletonScreen>
    );
  }
  if (isError || !data) {
    return <PanelError subject="dashboard" onRetry={() => void refetch()} />;
  }

  return (
    <>
      {/* The lifecycle at a glance. A status the admin must ACT on lights up only when
          it actually holds rounds — a highlighted zero is noise, and noise is how a
          dashboard stops being read. */}
      <section
        aria-label="Rounds by status"
        className="stagger grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7"
      >
        {STATUS_ORDER.map((status) => {
          const count = data.statusCounts[status];
          const needsAction = ACTION_STATUSES.includes(status) && count > 0;
          return (
            <Link key={status} to={`/admin/rounds?status=${status}`} className="rounded-tile no-underline focus-visible:shadow-focus focus-visible:outline-none" aria-label={`${STATUS_LABELS[status]}: ${count}. Open these rounds`}>
              <StatCard
                label={STATUS_LABELS[status]}
                value={String(count)}
                emphasis={needsAction ? 'alert' : 'quiet'}
                density="dense"
                data-testid={`status-tile-${status}`}
              />
            </Link>
          );
        })}
      </section>

    </>
  );
}

const ROUND_FILTER_KEYS = ['status', 'societyId', 'q', 'category'] as const;
const ROUND_FILTER_VALID = {
  category: isListedCategory,
  status: (value: string) => toStatus(value) !== undefined,
};

/**
 * Rounds across societies, filtered on the server by status, society, category and a
 * search over service, society and vendor name (FEAT-015). The filters live in the URL,
 * so a refresh — or a link sent to a colleague — opens the same list.
 */
export function RoundsPanel() {
  const { filters: raw, setFilters, clear, activeCount, generation } = useUrlFilters(ROUND_FILTER_KEYS, ROUND_FILTER_VALID);
  const [search, setSearch] = useDebouncedSearch(raw.q, (q) => setFilters({ q }), generation);
  const filters: AdminRoundsQuery = {
    status: toStatus(raw.status ?? ''),
    societyId: raw.societyId,
    q: raw.q,
    category: raw.category,
  };
  const roundsQuery = useAdminRounds(filters);
  const { data, isLoading, isPlaceholderData, refetch } = roundsQuery;
  const isError = queryStalled(roundsQuery);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Rounds</CardTitle>
      </CardHeader>

      <div className="mb-3 flex flex-col gap-3" role="search" aria-label="Filter rounds">
        <SearchField
          label="Search rounds"
          placeholder="Search by service, society or vendor"
          value={search}
          onChange={setSearch}
          maxLength={80}
        />
        <FilterChips
          label="Category"
          options={CATEGORY_FILTER_OPTIONS}
          value={raw.category ?? ''}
          onChange={(category) => setFilters({ category: category || undefined })}
        />
      </div>
      <div className="mb-2 grid gap-3 sm:grid-cols-2">
        <Field label="Status">
          {(props) => (
            <Select
              {...props}
              value={filters.status ?? ''}
              onChange={(e) => setFilters({ status: toStatus(e.target.value) })}
            >
              <option value="">All statuses</option>
              {STATUS_ORDER.map((status) => (
                <option key={status} value={status}>
                  {STATUS_LABELS[status]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Society">
          {(props) => (
            <SocietySelect {...props} value={filters.societyId ?? ''} onChange={(id) => setFilters({ societyId: id || undefined })} emptyLabel="All societies" searchLabel="Search societies to filter rounds" />
          )}
        </Field>
      </div>
      <ResultSummary
        className="mb-3"
        count={data?.length}
        noun={['round', 'rounds']}
        activeCount={activeCount}
        onClear={clear}
        busy={isPlaceholderData}
      />

      {isLoading && (
        <SkeletonScreen label="Loading rounds…" testId="admin-rounds-skeleton" className="flex flex-col gap-2.5">
          {[0, 1, 2].map((row) => (
            <div key={row} className="surface-solid flex items-center gap-5 rounded-tile p-4">
              <Skeleton className="h-4 w-1/4" delay={(row % 4) as 0 | 1 | 2 | 3} />
              <Skeleton radius="full" className="ml-auto h-6 w-24" delay={1} />
              <Skeleton className="h-4 w-20" delay={2} />
              <Skeleton className="h-4 w-24" delay={3} />
            </div>
          ))}
        </SkeletonScreen>
      )}
      {isError && <PanelError subject="rounds" onRetry={() => void refetch()} />}
      {data && data.length === 0 && (
        <EmptyState
          icon="info"
          title={activeCount > 0 ? 'No rounds match these filters' : 'No rounds yet'}
          description={activeCount > 0 ? 'Loosen a filter, or clear them all.' : 'Open a round for a society to start pooling demand.'}
          data-testid="admin-rounds-empty"
          action={
            activeCount > 0 ? (
              <Button variant="secondary" onClick={clear}>
                Clear filters
              </Button>
            ) : undefined
          }
        />
      )}
      {data && data.length > 0 && (
        <div className="results" aria-busy={isPlaceholderData}>
        <DataRows>
          {data.map((round) => (
            <DataRow
              key={round.id}
              className="row-in"
              data-testid="admin-round-row"
              title={
                <Link
                  to={`/admin/rounds/${round.id}`}
                  className="t rounded-chip text-brand-ink underline-offset-4 hover:underline focus-visible:outline-none focus-visible:shadow-focus"
                >
                  {round.service.name}
                </Link>
              }
              meta={
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  {round.society.name}
                  <span aria-hidden="true" className="text-ink-soft">
                    ·
                  </span>
                  <span className="num">{formatDateTime(round.deadline)}</span>
                  {round.status === 'CANCELLED' && round.cancelReason && (
                    <span className="basis-full text-ink-muted" data-testid="round-cancel-reason">
                      Cancelled: {round.cancelReason}
                    </span>
                  )}
                </span>
              }
              columns={
                <>
                  <DataCell
                    label="Units / residents"
                    value={
                      /* Per-round, so the service IS known — unlike the mixed-service
                         demand total above (V2 P2). */
                      `${formatUnits(round.unitsCount, round.service)} / ${round.participantsCount}`
                    }
                  />
                  <DataCell
                    label={round.finalPrice !== null ? 'Final price' : 'Price'}
                    value={formatRupees(round.finalPrice ?? round.currentPrice)}
                  />
                </>
              }
              trailing={<StatusBadge status={round.status} />}
            />
          ))}
        </DataRows>
        <ShowMore hasMore={roundsQuery.hasMore} loaded={data.length} total={roundsQuery.total} busy={roundsQuery.loadingMore} onMore={roundsQuery.loadMore} noun={['round', 'rounds']} />
        </div>
      )}
    </Card>
  );
}

/**
 * BUG-029: the first thing an admin sees when residents are waiting. It names the newest
 * request and is one link from a New round form with society and service already chosen.
 * Reads the same dashboard query as the list below, so it costs no extra request.
 */
function AsksAlert() {
  const { data } = useAdminDashboard();
  const newest = data?.asks[0];
  if (!newest) return null;
  const residents = newest.askCount === 1 ? '1 resident is' : `${newest.askCount} residents are`;
  // V2 P2-1: count from the server's total, not the 20 rows listed, so it matches the sidebar.
  const more = data.asksWaiting - 1;
  return (
    // V2 P3-4: a labelled region with an action, not a live region (it is there at mount).
    <section aria-labelledby="asks-alert-title" data-testid="asks-alert" className="mb-6">
      <Card surface="tint">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-control bg-amber-ink/15 text-amber-ink">
            <Icon name="bell" size={20} strokeWidth={2} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-eyebrow uppercase text-ink-muted">Residents are asking</span>
            <span id="asks-alert-title" className="break-words text-lead font-extrabold text-ink">
              {newest.society.name} asked for {newest.service.name}
            </span>
            <span className="text-meta text-ink-muted">
              {timeAgo(newest.latest)} · {residents} waiting. Set the price tiers and a deadline to open a group buy.
              {more > 0 && (
                <>
                  {' '}
                  <Link to="/admin/requests" className="font-bold text-brand-ink underline">
                    +{more} more waiting
                  </Link>
                </>
              )}
            </span>
          </div>
          <Link
            to={openRoundHref(newest.society.id, newest.service.id)}
            className="inline-flex min-h-touch shrink-0 items-center gap-2 self-start rounded-control paint-mono px-4 text-meta font-bold text-on-fill no-underline t press focus-visible:shadow-focus focus-visible:outline-none sm:self-center"
          >
            Open a round
            <Icon name="forward" size={15} strokeWidth={2.2} />
          </Link>
        </div>
      </Card>
    </section>
  );
}

/**
 * Super-admin dashboard (FEAT-005; FEAT-041 decluttered): the request alert, quick actions, the
 * platform numbers and the rounds by status. Requests, the rounds list and reports have their
 * own sidebar pages.
 *
 * Originally: where to act at a glance. Status tiles (the
 * "Needs vendor" and "Awaiting delivery" tiles are highlighted), demand pledged per
 * society, payment totals, and the filterable rounds list.
 */
export function AdminDashboardPage() {
  // V2 r4 P3-1: links shared before FEAT-041 (`/admin?status=…`, `/admin?asks=most`) open the page
  // that now owns that list, with the same query, instead of silently dropping it.
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  if (ROUND_FILTER_KEYS.some((key) => params.has(key))) return <Navigate to={`/admin/rounds${location.search}`} replace />;
  if (params.has('asks')) return <Navigate to={`/admin/requests${location.search}`} replace />;
  return (
    <AdminLayout title="Dashboard" subtitle="Your societies, members and group buys at a glance">
      <AsksAlert />
      <AdminOverview />
      <DashboardSummary />
    </AdminLayout>
  );
}

/**
 * FEAT-041: Reports — demand by society and the payment totals, moved off the dashboard to
 * their own page. Reads the same dashboard query.
 */
export function ReportsSummary() {
  const dashboard = useAdminDashboard();
  const { data, isLoading, refetch } = dashboard;
  const isError = queryStalled(dashboard);
  if (isLoading) {
    return (
      <SkeletonScreen label="Loading reports…" testId="reports-skeleton" className="grid gap-4 md:grid-cols-3">
        <Skeleton radius="inset" className="h-40 md:col-span-2" />
        <Skeleton radius="inset" className="h-40" delay={1} />
      </SkeletonScreen>
    );
  }
  if (isError || !data) return <PanelError subject="reports" onRetry={() => void refetch()} />;
  return (
      <div className="grid gap-4 md:grid-cols-3">
      <Card className="md:col-span-2">
        <CardHeader>
          <CardTitle>Demand by society</CardTitle>
          {/* FEAT-010: this figure sums units ACROSS services, so there is no single
              unit to name — 3 rooms of painting and 2 ACs are 5 here. Said explicitly
              rather than labelled with one service's word, which would be wrong. */}
          <CardDescription>
            Units pledged in open rounds — mixed services, so counts are not comparable
          </CardDescription>
        </CardHeader>
        <DemandRows />
      </Card>

      <div className="flex flex-col gap-4">
        <StatCard
          label="Collected"
          value={formatRupees(data.payments.collectedAmount)}
          icon="check"
          note="Assigned, delivered and rated rounds"
          emphasis="lead"
          data-testid="payments-collected"
        />
        <StatCard
          label="Outstanding"
          value={formatRupees(data.payments.outstandingAmount)}
          icon="clock"
          data-testid="payments-outstanding"
        />
      </div>
    </div>
  );
}

/** FEAT-041: Requests — what residents are asking for, on its own page. */
export function RequestsList() {
  const dashboard = useAdminDashboard();
  const { data, isLoading, refetch } = dashboard;
  const isError = queryStalled(dashboard);
  if (isLoading) return <SkeletonScreen label="Loading requests…" testId="requests-skeleton"><Skeleton radius="inset" className="h-40" /></SkeletonScreen>;
  if (isError || !data) return <PanelError subject="requests" onRetry={() => void refetch()} />;
  return <AsksCard asks={data.asks} mostAsked={data.asksMostAsked} />;
}

/** FEAT-044: demand per society, a page at a time by name (there may be thousands). */
function DemandRows() {
  const demand = useAdminDemand();
  const list = demand.data ?? [];
  if (demand.isLoading) return <Skeleton radius="inset" className="h-24" />;
  if (demand.isError) return <p role="alert" className="text-caption font-bold text-danger-ink">{errorMessage(demand.error, "Couldn't load demand.")}</p>;
  if (list.length === 0) return <p className="text-caption text-ink-muted">No societies yet.</p>;
  return (
    <>
      <DataRows>
        {list.map((row) => (
          <DataRow
            key={row.society.id}
            title={row.society.name}
            meta={row.society.city}
            columns={
              <>
                <DataCell label="Open rounds" value={row.openRounds} />
                <DataCell label="Units (mixed)" value={row.unitsPledged} />
                <DataCell label="Residents joined" value={row.residentsJoined} />
              </>
            }
          />
        ))}
      </DataRows>
      <ShowMore hasMore={demand.hasMore} loaded={list.length} total={demand.total} busy={demand.loadingMore} onMore={demand.loadMore} noun={['society', 'societies']} />
    </>
  );
}
