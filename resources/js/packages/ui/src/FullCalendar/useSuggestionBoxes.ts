import { computed, type ComputedRef, type Ref } from 'vue';
import type { Dayjs } from 'dayjs';
import type { CalendarSettings } from './calendarSettings';
import type { SuggestionBox } from './calendarTypes';
import type { CalendarSuggestion } from './suggestionTypes';
import { getLocalizedDayJs } from '../utils/time';

const NO_SUGGESTION_BOXES: SuggestionBox[] = [];

export function useSuggestionBoxes(params: {
    suggestions: () => CalendarSuggestion[] | undefined;
    viewDays: ComputedRef<Dayjs[]>;
    calendarSettings: Ref<CalendarSettings>;
    minutesToPixels: (minutes: number) => number;
}) {
    const suggestionBoxes = computed<SuggestionBox[]>(() => {
        const suggestions = params.suggestions();
        if (!suggestions || suggestions.length === 0) return [];

        const s = params.calendarSettings.value;
        const startMin = s.startHour * 60;
        const endMin = s.endHour * 60;
        const boxes: SuggestionBox[] = [];

        for (const day of params.viewDays.value) {
            const dateStr = day.format('YYYY-MM-DD');
            const dayStart = day.startOf('day');
            const dayEnd = day.add(1, 'day').startOf('day');

            for (const suggestion of suggestions) {
                const suggestionStart = getLocalizedDayJs(suggestion.start);
                const suggestionEnd = getLocalizedDayJs(suggestion.end);

                if (!suggestionEnd.isAfter(dayStart) || !suggestionStart.isBefore(dayEnd)) continue;

                const actualStart = suggestionStart.isAfter(dayStart) ? suggestionStart : dayStart;
                const actualEnd = suggestionEnd.isBefore(dayEnd) ? suggestionEnd : dayEnd;

                const clampedStart = Math.max(
                    actualStart.hour() * 60 + actualStart.minute(),
                    startMin
                );
                // The exclusive day boundary is minute 1440, not midnight's wall-clock 0.
                const clampedEnd = Math.min(
                    actualEnd.isSame(dayEnd) ? 24 * 60 : actualEnd.hour() * 60 + actualEnd.minute(),
                    endMin
                );

                if (clampedEnd <= clampedStart) continue;

                const top = params.minutesToPixels(clampedStart - startMin);
                const height = params.minutesToPixels(clampedEnd - clampedStart);

                if (height > 0) {
                    boxes.push({ dateStr, top, height, suggestion });
                }
            }
        }

        return boxes;
    });

    // Grouped once per data change so each day column gets a stable array
    const suggestionBoxesByDay = computed(() => {
        const byDay: Record<string, SuggestionBox[]> = {};
        for (const box of suggestionBoxes.value) {
            (byDay[box.dateStr] ??= []).push(box);
        }
        return byDay;
    });

    function suggestionBoxesForDay(dateStr: string): SuggestionBox[] {
        return suggestionBoxesByDay.value[dateStr] ?? NO_SUGGESTION_BOXES;
    }

    function getSuggestionBoxLabel(box: SuggestionBox): string {
        const start = getLocalizedDayJs(box.suggestion.start).format('HH:mm');
        const end = getLocalizedDayJs(box.suggestion.end).format('HH:mm');
        const title = [box.suggestion.projectName, box.suggestion.description]
            .filter(Boolean)
            .join(' · ');
        return title
            ? `Suggested: ${title} (${start} - ${end})`
            : `Suggested time entry (${start} - ${end})`;
    }

    return {
        suggestionBoxes,
        suggestionBoxesForDay,
        getSuggestionBoxLabel,
    };
}
