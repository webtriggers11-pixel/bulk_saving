import { useRef, useState } from 'react';
import type { AdminWaitlistEntryDto, AdminWaitlistSociety } from '@bulk/shared';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { ConfirmSheet } from '../../components/ui/confirm-sheet';
import { DataCell, DataRow, DataRows } from '../../components/ui/data-rows';
import { EmptyState } from '../../components/ui/empty-state';
import { Icon } from '../../components/ui/icon';
import { ResultSummary } from '../../components/ui/result-summary';
import { SearchField } from '../../components/ui/search-field';
import { ShowMore } from '../../components/ui/show-more';
import { Skeleton } from '../../components/ui/skeleton';
import { StatCard } from '../../components/ui/stat';
import { useDebouncedSearch, useUrlFilters } from '../../lib/filters';
import { OFFLINE_WAITING_LABEL, queryStalled } from '../../lib/offline';
import { AdminLayout } from './AdminLayout';
import { PanelError } from './AdminDashboardPage';
import { errorMessage, formatDateTime } from './adminFormat';
import { useRemoveFromWaitlist, useWaitlist, useWaitlistSocieties, useWaitlistSummary } from './useAdmin';

const FILTER_KEYS = ['q', 'society'] as const;

/** Where a sign-up came from, in words: the `?from=` of the link they opened. */
const sourceLabel = (from: string | null): string =>
  from === null ? 'Not known' : from.charAt(0).toUpperCase() + from.slice(1).replace(/-/g, ' ');

/** Opens a chat with this person, with an opening line that says who is writing and why. */
export function waitlistChatHref(person: Pick<AdminWaitlistEntryDto, 'name' | 'phone' | 'society'>): string {
  const text = `Hi ${person.name}, this is Bulk Saving. You put ${person.society} on our waitlist.`;
  return `https://wa.me/${person.phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
}

/** Totals, then what people want and which link brought them. */
function Summary() {
  const summary = useWaitlistSummary();
  const { data } = summary;
  if (!data) {
    return queryStalled(summary) ? (
      <PanelError subject="waitlist totals" onRetry={() => void summary.refetch()} />
    ) : (
      <Skeleton radius="card" className="h-28" />
    );
  }
  const lists = [
    { title: 'What they want', testId: 'waitlist-services', rows: data.services.map((s) => ({ key: s.slug, label: s.name, people: s.people })) },
    { title: 'Where they came from', testId: 'waitlist-sources', rows: data.sources.map((s) => ({ key: s.from ?? '', label: sourceLabel(s.from), people: s.people })) },
  ];
  return (
    <>
      <div className="grid grid-cols-3 gap-3" data-testid="waitlist-totals">
        <StatCard density="dense" label="People" value={String(data.people)} emphasis="quiet" />
        <StatCard density="dense" label="Societies" value={String(data.societies)} emphasis="quiet" />
        <StatCard density="dense" label="On a committee" value={String(data.committee)} emphasis="quiet" />
      </div>
      {data.people > 0 && (
        <div className="grid gap-6 md:grid-cols-2">
          {lists.map((list) => (
            <Card key={list.title}>
              <CardHeader>
                <CardTitle>{list.title}</CardTitle>
              </CardHeader>
              {list.rows.length === 0 ? (
                <p className="text-caption text-ink-muted">Nobody has said yet.</p>
              ) : (
                <ul className="flex flex-col gap-2" data-testid={list.testId}>
                  {list.rows.map((row) => (
                    <li key={row.key} className="flex items-baseline justify-between gap-4 text-body text-ink">
                      <span className="min-w-0 break-words">{row.label}</span>
                      <span className="num font-extrabold">{row.people}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

/** Societies by people waiting, most first: the one at the top is the one to call. */
function Societies({ onOpen }: { onOpen: (society: AdminWaitlistSociety) => void }) {
  const societies = useWaitlistSocieties();
  const rows = societies.data ?? [];
  if (societies.data && rows.length === 0) return null; // the people card below says it once
  return (
    <Card>
      <CardHeader>
        <CardTitle>Societies waiting</CardTitle>
        <CardDescription>Most people first. Small differences in spelling count as one society.</CardDescription>
      </CardHeader>
      {societies.isLoading && <Skeleton radius="inset" className="h-24" />}
      {!societies.isLoading && queryStalled(societies) && <PanelError subject="societies" onRetry={() => void societies.refetch()} />}
      {rows.length > 0 && (
        <>
          <DataRows>
            {rows.map((society) => (
              <DataRow
                key={society.key}
                title={society.name}
                meta={society.city}
                data-testid="waitlist-society"
                columns={
                  <>
                    <DataCell label="People" value={society.people} />
                    <DataCell label="On the committee" value={society.committee} />
                  </>
                }
                trailing={
                  <Button variant="outline" size="sm" onClick={() => onOpen(society)} aria-label={`See who is waiting in ${society.name}, ${society.city}`}>
                    See people
                  </Button>
                }
              />
            ))}
          </DataRows>
          <ShowMore hasMore={societies.hasMore} loaded={rows.length} total={societies.total} busy={societies.loadingMore} onMore={societies.loadMore} noun={['society', 'societies']} />
        </>
      )}
    </Card>
  );
}

function PersonRow({ person, onRemove }: { person: AdminWaitlistEntryDto; onRemove: () => void }) {
  return (
    <DataRow
      data-testid="waitlist-person"
      title={
        <span className="flex flex-wrap items-center gap-2">
          <span className="min-w-0 break-words">{person.name}</span>
          {person.committee && <Badge tone="teal">Committee</Badge>}
        </span>
      }
      meta={
        <span className="flex flex-col gap-1 break-words">
          <span>
            {person.society}, {person.city} · <span className="num">{person.phone}</span>
          </span>
          {person.services.length > 0 && <span>Wants: {person.services.join(', ')}</span>}
          <span className="text-ink-soft">
            {formatDateTime(person.joinedAt)}
            {person.from ? ` · ${sourceLabel(person.from)}` : ''}
          </span>
        </span>
      }
      trailing={
        <>
          <a
            href={waitlistChatHref(person)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Message ${person.name} on WhatsApp`}
            className="inline-flex min-h-touch items-center gap-2 rounded-control px-3 text-meta font-bold text-brand-ink t hover:bg-paper/60 focus-visible:shadow-focus focus-visible:outline-none"
          >
            <Icon name="chat" size={17} strokeWidth={2} />
            WhatsApp
          </a>
          <Button variant="ghost" size="sm" onClick={onRemove} aria-label={`Remove ${person.name} from the waitlist`}>
            Remove
          </Button>
        </>
      }
    />
  );
}

/** `/admin/waitlist` (FEAT-057, ADR-0067): who is waiting for us to start in their society. */
export function AdminWaitlistPage() {
  const { filters, setFilters, clear, activeCount, generation } = useUrlFilters(FILTER_KEYS);
  const [search, setSearch] = useDebouncedSearch(filters.q, (q) => setFilters({ q }), generation);
  const people = useWaitlist({ q: filters.q, society: filters.society });
  const remove = useRemoveFromWaitlist();
  const [asking, setAsking] = useState<AdminWaitlistEntryDto | null>(null);
  const peopleCard = useRef<HTMLDivElement>(null);
  const { data, isLoading, isPlaceholderData } = people;

  function openSociety(society: AdminWaitlistSociety) {
    // One change: two in a row would each start from the same URL, and the second would win.
    setFilters({ society: society.key, q: undefined });
    // The list it changes is below the fold.
    peopleCard.current?.focus({ preventScroll: true });
    peopleCard.current?.scrollIntoView?.({ block: 'start' });
  }

  return (
    <AdminLayout title="Waitlist" subtitle="People who asked us to start in their society, from the website">
      <div className="flex flex-col gap-6">
        <Summary />
        <Societies onOpen={openSociety} />
        <div ref={peopleCard} tabIndex={-1} role="group" aria-label="People waiting" className="scroll-mt-20 focus:outline-none">
          <Card>
            <CardHeader>
              <CardTitle>People</CardTitle>
              <CardDescription>Newest first. Nobody here has an account yet. Remove anyone who asks you to.</CardDescription>
            </CardHeader>
            <div className="mb-4 flex flex-col gap-3" role="search" aria-label="Filter people">
              <SearchField label="Search the waitlist" placeholder="Search by name, society, city or phone" value={search} onChange={setSearch} maxLength={80} />
              {filters.society && data && data.length > 0 && !isPlaceholderData && (
                <p className="text-meta text-ink-muted" data-testid="waitlist-showing">
                  Showing <span className="font-bold text-ink">{data[0].society}, {data[0].city}</span>
                </p>
              )}
              <ResultSummary count={people.total} noun={['person', 'people']} activeCount={activeCount} onClear={clear} busy={isPlaceholderData} />
            </div>
            {isLoading && <Skeleton radius="inset" className="h-24" />}
            {!isLoading && queryStalled(people) && <PanelError subject="waitlist" onRetry={() => void people.refetch()} />}
            {data && data.length === 0 && (
              <EmptyState
                icon={activeCount > 0 ? 'search' : 'users'}
                title={activeCount > 0 ? 'Nobody matches' : 'Nobody is waiting yet'}
                description={activeCount > 0 ? 'Loosen a filter, or clear them all.' : 'Share the waitlist page of your website. Everyone who signs up shows here.'}
              />
            )}
            {data && data.length > 0 && (
              <div className="results" aria-busy={isPlaceholderData}>
                <DataRows>
                  {data.map((person) => (
                    <PersonRow
                      key={person.id}
                      person={person}
                      onRemove={() => {
                        remove.reset();
                        setAsking(person);
                      }}
                    />
                  ))}
                </DataRows>
                <ShowMore hasMore={people.hasMore} loaded={data.length} total={people.total} busy={people.loadingMore} onMore={people.loadMore} noun={['person', 'people']} />
              </div>
            )}
          </Card>
        </div>
      </div>
      <ConfirmSheet
        open={asking !== null}
        onClose={() => setAsking(null)}
        title={`Remove ${asking?.name ?? ''} from the waitlist?`}
        consequence="Their name and number are deleted for good."
        confirmLabel="Yes, remove"
        pendingLabel={remove.isPaused ? OFFLINE_WAITING_LABEL : 'Removing…'}
        keepLabel="Keep them"
        busy={remove.isPending}
        error={remove.isError ? errorMessage(remove.error) : null}
        onConfirm={() => {
          if (asking) remove.mutate(asking.id, { onSuccess: () => setAsking(null) });
        }}
        data-testid="waitlist-remove-confirm"
      />
    </AdminLayout>
  );
}
