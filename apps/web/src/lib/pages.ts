import { keepPreviousData, useInfiniteQuery, type InfiniteData, type QueryKey, type UseInfiniteQueryResult } from '@tanstack/react-query';
import type { Page, PageQuery } from '@bulk/shared';

/** What a screen needs from a paged list (FEAT-025, ADR-0035). */
export interface Paged<T> {
  /** Every item loaded so far, first page first. `undefined` until the first page lands. */
  data: T[] | undefined;
  /** How many match in all — from the newest page. */
  total: number | undefined;
  hasMore: boolean;
  loadMore: () => void;
  loadingMore: boolean;
  isLoading: boolean;
  isError: boolean;
  isPaused: boolean;
  isPlaceholderData: boolean;
  /** False while what is on screen is only what an earlier visit left in the cache. */
  isFetchedAfterMount: boolean;
  error: Error | null;
  refetch: () => Promise<unknown>;
  status: UseInfiniteQueryResult['status'];
  fetchStatus: UseInfiniteQueryResult['fetchStatus'];
}

interface PagedOptions<T> {
  queryKey: QueryKey;
  fetchPage: (page: PageQuery) => Promise<Page<T>>;
  limit?: number;
  refetchInterval?: number;
  refetchOnWindowFocus?: boolean;
  placeholderData?: 'keepPrevious';
  enabled?: boolean;
}

/**
 * One hook for every paged list. The screens keep reading `data` as the flat array they
 * always had; "Show more" is `loadMore`, and `total` says how many there are in all.
 * Live polling (ADR-0010) refetches every loaded page in order, so a row that moved pages
 * is not shown twice.
 */
export function usePagedQuery<T>({ queryKey, fetchPage, limit, refetchInterval, refetchOnWindowFocus, placeholderData, enabled }: PagedOptions<T>): Paged<T> {
  const query = useInfiniteQuery<Page<T>, Error, InfiniteData<Page<T>, string | null>, QueryKey, string | null>({
    queryKey,
    queryFn: ({ pageParam }) => fetchPage({ limit, ...(pageParam ? { cursor: pageParam } : {}) }),
    initialPageParam: null,
    // Defensive: a malformed or empty response (a mocked fetch that resolves to nothing, a
    // proxy that strips the body) must not throw inside the observer — it ends the list.
    getNextPageParam: (last) => last?.nextCursor ?? null,
    refetchInterval,
    refetchOnWindowFocus,
    enabled,
    ...(placeholderData === 'keepPrevious' ? { placeholderData: keepPreviousData } : {}),
  });
  const pages = query.data?.pages;
  return {
    data: pages ? pages.flatMap((page) => page?.items ?? []) : undefined,
    total: pages ? pages[pages.length - 1]?.total : undefined,
    hasMore: query.hasNextPage,
    loadMore: () => {
      if (!query.isFetchingNextPage) void query.fetchNextPage();
    },
    loadingMore: query.isFetchingNextPage,
    isLoading: query.isLoading,
    isError: query.isError,
    isPaused: query.fetchStatus === 'paused',
    isPlaceholderData: query.isPlaceholderData,
    isFetchedAfterMount: query.isFetchedAfterMount,
    error: query.error,
    refetch: () => query.refetch(),
    status: query.status,
    fetchStatus: query.fetchStatus,
  };
}

/** Thrown by {@link fetchAllPages} at its cap: retrying can't help (FEAT-044 V2 r2 P3-7). */
export class CatalogTooLargeError extends Error {}

/** React Query retry rule for a catalog walk: never retry a too-large catalog. */
export function retryUnlessTooLarge(failureCount: number, error: Error): boolean {
  return !(error instanceof CatalogTooLargeError) && failureCount < 3;
}

/**
 * Walk every page, for a picker over an admin-curated catalog (services, vendors: dozens to
 * hundreds; ADR-0051 §5). Capped, and LOUD at the cap (FEAT-044 V2 P2-1): past `maxPages`
 * it throws rather than hand back a silently truncated list. The picker then shows its error,
 * which is the signal to give it search like SocietySelect.
 */
export async function fetchAllPages<T>(fetchPage: (page: PageQuery) => Promise<Page<T>>, limit = 50, maxPages = 40): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | undefined;
  for (let n = 0; n < maxPages; n += 1) {
    const page = await fetchPage({ limit, ...(cursor ? { cursor } : {}) });
    items.push(...page.items);
    if (!page.nextCursor) return items;
    cursor = page.nextCursor;
  }
  throw new CatalogTooLargeError(`More than ${limit * maxPages} items: this picker needs search.`);
}
