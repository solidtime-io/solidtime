import { describe, expect, it } from 'vitest';
import type { CalendarSuggestion } from '../FullCalendar/suggestionTypes';
import { groupSuggestionsByDay, mergeDays } from './suggestionsByDay';

function suggestion(id: string, start: string, end: string): CalendarSuggestion {
    return { id, description: '', start, end };
}

describe('groupSuggestionsByDay', () => {
    it('groups by start day, latest first', () => {
        const byDay = groupSuggestionsByDay([
            suggestion('a', '2026-12-10T09:00:00Z', '2026-12-10T10:00:00Z'),
            suggestion('b', '2026-12-11T08:00:00Z', '2026-12-11T09:00:00Z'),
            suggestion('c', '2026-12-10T14:00:00Z', '2026-12-10T15:00:00Z'),
        ]);
        expect(Object.keys(byDay).sort()).toEqual(['2026-12-10', '2026-12-11']);
        expect(byDay['2026-12-10']!.map((s) => s.id)).toEqual(['c', 'a']);
    });

    it('keeps an overnight suggestion on the day it starts', () => {
        const byDay = groupSuggestionsByDay([
            suggestion('a', '2026-12-10T23:00:00Z', '2026-12-11T01:00:00Z'),
        ]);
        expect(Object.keys(byDay)).toEqual(['2026-12-10']);
    });

    it('handles missing suggestions', () => {
        expect(groupSuggestionsByDay(undefined)).toEqual({});
    });
});

describe('mergeDays', () => {
    it('merges without duplicates, latest first', () => {
        expect(mergeDays(['2026-12-10', '2026-12-08'], ['2026-12-09', '2026-12-10'])).toEqual([
            '2026-12-10',
            '2026-12-09',
            '2026-12-08',
        ]);
    });
});
