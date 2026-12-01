import type { QueryClient } from '@tanstack/vue-query';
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
 * Optimistically updates every cached time entry list and returns a function
 * that restores the previous state.
 */
export async function updateTimeEntryLists(
    queryClient: QueryClient,
    update: (entries: TimeEntry[], pageIndex: number) => TimeEntry[]
): Promise<() => void> {
    await queryClient.cancelQueries({ queryKey: queryKeys.timeEntries });
    const previous = queryClient.getQueriesData({ queryKey: queryKeys.timeEntries });
    queryClient.setQueriesData({ queryKey: queryKeys.timeEntries }, (cached: unknown) =>
        mapTimeEntryList(cached, update)
    );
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
