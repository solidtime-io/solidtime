import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { describe, expect, it, vi } from 'vitest';
import { fetchAllPages } from './fetchAllPages';
import { getLastWorkTimeEntry } from './timeEntries/timeEntry';
import { mapTimeEntryList } from './timeEntries/cache';
import { timeEntry } from './testUtils';

dayjs.extend(utc);

describe('fetchAllPages', () => {
    it('makes one request when everything fits on one page', async () => {
        const fetchPage = vi.fn().mockResolvedValue({
            data: [1, 2],
            meta: { per_page: 15, last_page: 1 },
        });
        expect(await fetchAllPages(fetchPage)).toEqual([1, 2]);
        expect(fetchPage).toHaveBeenCalledOnce();
    });

    it('loads every page in order', async () => {
        const fetchPage = vi.fn((page: number) =>
            Promise.resolve({ data: [page], meta: { per_page: 1, last_page: 3 } })
        );
        expect(await fetchAllPages(fetchPage)).toEqual([1, 2, 3]);
    });
});

describe('getLastWorkTimeEntry', () => {
    const now = dayjs.utc('2026-07-14T13:00:00Z');

    it('skips breaks and entries that start in the future', () => {
        const entries = [
            timeEntry({ id: 'future', start: '2026-07-14T14:00:00Z' }),
            timeEntry({ id: 'break', start: '2026-07-14T12:00:00Z', type: 'break' }),
            timeEntry({ id: 'last-work', start: '2026-07-14T11:00:00Z' }),
        ];
        expect(getLastWorkTimeEntry(entries, now)?.id).toBe('last-work');
    });

    it('treats entries without a type as work for servers without breaks', () => {
        const entry = { ...timeEntry({ id: 'untyped' }), type: undefined };
        expect(getLastWorkTimeEntry([entry as never], now)?.id).toBe('untyped');
    });

    it('returns null when there is no work entry', () => {
        expect(getLastWorkTimeEntry([], now)).toBeNull();
    });
});

describe('mapTimeEntryList', () => {
    const remove = (entries: { id: string }[]) => entries.filter((entry) => entry.id !== 'a');

    it('updates a single page list', () => {
        const cached = { data: [timeEntry({ id: 'a' }), timeEntry({ id: 'b' })], meta: {} };
        expect(mapTimeEntryList(cached, remove as never)).toEqual({
            data: [timeEntry({ id: 'b' })],
            meta: {},
        });
    });

    it('updates every page of an infinite list and passes the page index', () => {
        const cached = {
            pages: [{ data: [timeEntry({ id: 'a' })] }, { data: [timeEntry({ id: 'c' })] }],
            pageParams: [],
        };
        const pageIndexes: number[] = [];
        const result = mapTimeEntryList(cached, (entries, index) => {
            pageIndexes.push(index);
            return remove(entries) as never;
        }) as typeof cached;
        expect(result.pages.map((page) => page.data.map((entry) => entry.id))).toEqual([[], ['c']]);
        expect(pageIndexes).toEqual([0, 1]);
    });

    it('leaves unknown cache shapes untouched', () => {
        const cached = { totals: 3 };
        expect(mapTimeEntryList(cached, remove as never)).toBe(cached);
        expect(mapTimeEntryList(undefined, remove as never)).toBeUndefined();
    });
});
