import { computed, ref } from 'vue';
import { describe, expect, it } from 'vitest';
import { getLocalizedDayJs } from '../utils/time';
import type { CalendarSuggestion } from './suggestionTypes';
import { useSuggestionBoxes } from './useSuggestionBoxes';

function boxesForRange(start: string, end: string, startHour = 0, endHour = 24) {
    const suggestion: CalendarSuggestion = { id: 'suggestion', description: '', start, end };
    return useSuggestionBoxes({
        suggestions: () => [suggestion],
        viewDays: computed(() =>
            ['2026-12-10', '2026-12-11'].map((day) => getLocalizedDayJs(`${day}T00:00:00Z`))
        ),
        calendarSettings: ref({
            snapMinutes: 15,
            startHour,
            endHour,
            slotMinutes: 15,
            eventTimeDisplay: 'duration',
            groupActivity: true,
        }),
        minutesToPixels: (minutes) => minutes,
    }).suggestionBoxes.value;
}

describe('useSuggestionBoxes day boundaries', () => {
    it('renders the last minute of a suggestion ending at midnight only on its starting day', () => {
        // Grown to the minimum height upwards, as there is no room below
        expect(boxesForRange('2026-12-10T23:59:00Z', '2026-12-11T00:00:00Z')).toMatchObject([
            { dateStr: '2026-12-10', top: 1424, height: 16 },
        ]);
    });

    it('draws short suggestions at the minimum height from their start', () => {
        expect(boxesForRange('2026-12-10T15:27:00Z', '2026-12-10T15:29:00Z')).toMatchObject([
            { dateStr: '2026-12-10', top: 927, height: 16 },
        ]);
    });

    it('clips an overnight suggestion at minute 1440 and continues on the next day', () => {
        expect(boxesForRange('2026-12-10T23:30:00Z', '2026-12-11T00:30:00Z')).toMatchObject([
            { dateStr: '2026-12-10', top: 1410, height: 30 },
            { dateStr: '2026-12-11', top: 0, height: 30 },
        ]);
    });

    it('still clips suggestions to the configured visible hours', () => {
        expect(boxesForRange('2026-12-10T17:30:00Z', '2026-12-11T09:30:00Z', 8, 18)).toMatchObject([
            { dateStr: '2026-12-10', top: 570, height: 30 },
            { dateStr: '2026-12-11', top: 0, height: 90 },
        ]);
    });
});
