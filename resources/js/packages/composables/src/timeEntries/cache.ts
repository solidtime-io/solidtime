import type { QueryClient, QueryKey } from '@tanstack/vue-query';
import type { TimeEntry } from '@/packages/api/src';
import { queryKeys } from '../queryKeys';

type TimeEntryPage = { data: TimeEntry[] };

function isTimeEntryPage(value: unknown): value is TimeEntryPage {
    return (
        !!value && typeof value === 'object' && Array.isArray((value as { data?: unknown }).data)
    );
}

/**
 * Applies `update` to the entries of a cached time entry list. Supports the
 * list shapes the apps use: a single page (`{ data }`) and infinite queries
 * (`{ pages: [{ data }] }`). Unknown shapes are returned unchanged.
 */
export function mapTimeEntryList(
    cached: unknown,
    update: (entries: TimeEntry[], pageIndex: number) => TimeEntry[]
): unknown {
    if (!cached || typeof cached !== 'object') {
        return cached;
    }
    const pages = (cached as { pages?: unknown }).pages;
    if (Array.isArray(pages)) {
        return {
            ...cached,
            pages: pages.map((page, index) =>
                isTimeEntryPage(page) ? { ...page, data: update(page.data, index) } : page
            ),
        };
    }
    if (isTimeEntryPage(cached)) {
        return { ...cached, data: update(cached.data, 0) };
    }
    return cached;
}

/**
 * Optimistically updates cached time entry lists under `queryKey` and returns
 * a function that restores only those lists to their previous state.
 */
export async function updateTimeEntryLists(
    queryClient: QueryClient,
    update: (entries: TimeEntry[], pageIndex: number, queryKey: QueryKey) => TimeEntry[],
    queryKey: QueryKey = queryKeys.timeEntries
): Promise<() => void> {
    await queryClient.cancelQueries({ queryKey });
    const previous = queryClient.getQueriesData({ queryKey });
    for (const [key, cached] of previous) {
        queryClient.setQueryData(
            key,
            mapTimeEntryList(cached, (entries, pageIndex) => update(entries, pageIndex, key))
        );
    }
    return () => {
        for (const [queryKey, data] of previous) {
            queryClient.setQueryData(queryKey, data);
        }
    };
}

export function invalidateTimeEntries(queryClient: QueryClient) {
    queryClient.invalidateQueries({ queryKey: queryKeys.timeEntries });
    queryClient.invalidateQueries({ queryKey: queryKeys.currentTimeEntry });
}
