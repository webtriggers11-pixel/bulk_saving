import type { CommissionGroup, CommissionTotals } from '@bulk/shared';
import { Card, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { DataCell, DataRow, DataRows } from '../../components/ui/data-rows';
import { Fact } from '../../components/ui/fact';
import { ShowMore } from '../../components/ui/show-more';
import { Skeleton } from '../../components/ui/skeleton';
import { queryStalled } from '../../lib/offline';
import { PanelError } from './AdminDashboardPage';
import { formatRupees } from './adminFormat';
import { formatMonth } from './commission';
import { useCommissionBy, useCommissionReport } from './useAdmin';

/** The four figures every commission row ends with. */
function TotalsCells({ totals }: { totals: CommissionTotals }) {
  return (
    <>
      <DataCell label="Jobs" value={totals.jobs} />
      <DataCell label="Earned" value={formatRupees(totals.earned)} />
      <DataCell label="Settled" value={formatRupees(totals.settled)} />
      <DataCell label="Outstanding" value={formatRupees(totals.outstanding)} />
    </>
  );
}

const GROUPS: Record<CommissionGroup, { title: string; noun: [string, string] }> = {
  vendor: { title: 'Commission by vendor', noun: ['vendor', 'vendors'] },
  society: { title: 'Commission by society', noun: ['society', 'societies'] },
};

/** One vendor or society a row, by name, a page at a time (FEAT-056). */
function GroupCard({ group }: { group: CommissionGroup }) {
  const query = useCommissionBy(group);
  const { title, noun } = GROUPS[group];
  const rows = query.data ?? [];
  return (
    <Card data-testid={`commission-by-${group}`}>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      {query.isLoading && <Skeleton radius="inset" className="h-24" />}
      {queryStalled(query) && <PanelError subject={title.toLowerCase()} onRetry={() => void query.refetch()} />}
      {query.data && rows.length === 0 && <p className="text-caption text-ink-muted">Nothing here yet.</p>}
      {rows.length > 0 && (
        <>
          <DataRows>
            {rows.map((row) => (
              <DataRow key={row.id} title={row.name} data-testid={`commission-${group}-row`} columns={<TotalsCells totals={row} />} />
            ))}
          </DataRows>
          <ShowMore
            hasMore={query.hasMore}
            loaded={rows.length}
            total={query.total}
            busy={query.loadingMore}
            onMore={query.loadMore}
            noun={noun}
            data-testid={`commission-${group}-more`}
          />
        </>
      )}
    </Card>
  );
}

/** FEAT-056 (ADR-0066): what we have earned from delivered jobs, what is settled and what is still owed. */
export function CommissionReport() {
  const report = useCommissionReport();
  const { data } = report;
  return (
    <>
      <Card data-testid="commission-report">
        <CardHeader>
          <CardTitle>Commission</CardTitle>
          <CardDescription>From delivered jobs, on the units marked as paid</CardDescription>
        </CardHeader>
        {report.isLoading && <Skeleton radius="inset" className="h-24" />}
        {queryStalled(report) && <PanelError subject="commission report" onRetry={() => void report.refetch()} />}
        {data &&
          (data.totals.jobs === 0 ? (
            <p className="text-caption text-ink-muted">
              No delivered job has a commission yet. Set it when you assign a vendor, or on the round&apos;s own page.
            </p>
          ) : (
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Fact variant="plain" size="large" term="Earned" value={formatRupees(data.totals.earned)} testId="commission-total-earned" />
              <Fact variant="plain" size="large" term="Settled" value={formatRupees(data.totals.settled)} testId="commission-total-settled" />
              <Fact variant="plain" size="large" term="Outstanding" value={formatRupees(data.totals.outstanding)} testId="commission-total-outstanding" />
              <Fact variant="plain" size="large" term="Jobs" value={data.totals.jobs} testId="commission-total-jobs" />
            </dl>
          ))}
        {data && data.jobsWithoutRate > 0 && (
          <p className="mt-4 text-meta font-bold text-amber-ink" data-testid="commission-without-rate">
            {data.jobsWithoutRate === 1
              ? '1 delivered job has no commission set, so it is not counted here.'
              : `${data.jobsWithoutRate} delivered jobs have no commission set, so they are not counted here.`}
          </p>
        )}
      </Card>

      {data && data.totals.jobs > 0 && (
        <>
          <Card data-testid="commission-by-month">
            <CardHeader>
              <CardTitle>Commission by month</CardTitle>
              <CardDescription>By the month a job was delivered, newest first. The last 12 months with a job; the totals above cover all of them.</CardDescription>
            </CardHeader>
            <DataRows>
              {data.byMonth.map((row) => (
                <DataRow key={row.month} title={formatMonth(row.month)} data-testid="commission-month-row" columns={<TotalsCells totals={row} />} />
              ))}
            </DataRows>
          </Card>
          <GroupCard group="vendor" />
          <GroupCard group="society" />
        </>
      )}
    </>
  );
}
