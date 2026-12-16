import type { CalendarSuggestion } from '../FullCalendar/suggestionTypes';
import { getLocalizedDateFromTimestamp } from '../utils/time';

/**
 * Groups suggestions by the local day they start on, latest first within a day,
 * matching the order of the time entry list.
 */
export function groupSuggestionsByDay(
    suggestions: CalendarSuggestion[] | undefined
): Record<string, CalendarSuggestion[]> {
    const byDay: Record<string, CalendarSuggestion[]> = {};
    for (const suggestion of suggestions ?? []) {
        (byDay[getLocalizedDateFromTimestamp(suggestion.start)] ??= []).push(suggestion);
    }
    for (const day in byDay) {
        byDay[day]!.sort((a, b) => Date.parse(b.start) - Date.parse(a.start));
    }
    return byDay;
}

/** Days of entries and suggestions combined, latest first (YYYY-MM-DD sorts as a string). */
export function mergeDays(...dayLists: string[][]): string[] {
    return [...new Set(dayLists.flat())].sort((a, b) => b.localeCompare(a));
}
