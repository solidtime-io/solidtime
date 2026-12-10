import { computed, type ComputedRef, type Ref } from 'vue';
import type { Dayjs } from 'dayjs';
import type { CalendarSettings } from './calendarSettings';
import type { SuggestionBox } from './calendarTypes';
import type { CalendarSuggestion } from './suggestionTypes';
import { getLocalizedDayJs } from '../utils/time';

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
            const dayEnd = day.endOf('day');

            for (const suggestion of suggestions) {
                const suggestionStart = getLocalizedDayJs(suggestion.start);
                const suggestionEnd = getLocalizedDayJs(suggestion.end);

                if (suggestionEnd.isBefore(dayStart) || suggestionStart.isAfter(dayEnd)) continue;

                const actualStart = suggestionStart.isAfter(dayStart) ? suggestionStart : dayStart;
                const actualEnd = suggestionEnd.isBefore(dayEnd) ? suggestionEnd : dayEnd;

                const clampedStart = Math.max(
                    actualStart.hour() * 60 + actualStart.minute(),
                    startMin
                );
                const clampedEnd = Math.min(actualEnd.hour() * 60 + actualEnd.minute(), endMin);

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

    function suggestionBoxesForDay(dateStr: string): SuggestionBox[] {
        return suggestionBoxes.value.filter((b) => b.dateStr === dateStr);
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
