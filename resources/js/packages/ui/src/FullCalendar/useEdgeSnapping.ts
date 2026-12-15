import { computed, type ComputedRef, type Ref } from 'vue';
import type { Dayjs } from 'dayjs';
import { getLocalizedDayJs } from '../utils/time';
import type { CalendarSettings } from './calendarSettings';
import { SLOT_HEIGHT, type DayEvent } from './calendarTypes';

// How close (in pixels) the pointer has to be to another entry's edge to stick to it
export const EDGE_SNAP_PX = 8;

export interface SnappedEdge {
    // Exact time of the edge, seconds included, so entries line up without a gap
    time: Dayjs;
    // Minutes from the day's midnight (fractional)
    minutes: number;
}

export type FindEdge = (dayStr: string, minutes: number, excludeId?: string) => SnappedEdge | null;

function wallMinutes(time: Dayjs): number {
    return time.hour() * 60 + time.minute() + time.second() / 60;
}

/**
 * Lets drag, resize and selection stick to the start or end of a neighbouring
 * entry on the same day, so new or moved entries line up exactly instead of
 * leaving a small gap or overlap from grid snapping.
 */
export function useEdgeSnapping(params: {
    eventsByDay: ComputedRef<Record<string, DayEvent[]>>;
    calendarSettings: Ref<CalendarSettings>;
}): { findEdge: FindEdge } {
    // Edges per day, parsed once per change of the entries instead of on every pointer move
    // Minutes are wall-clock time like the grid's, so DST change days line up
    interface DayEdges {
        edges: { minutes: number; time: Dayjs; id: string }[];
    }
    // A fresh cache whenever the entries change (computed, so it's never stale mid-tick)
    const cacheRef = computed(() => {
        void params.eventsByDay.value;
        return new Map<string, DayEdges>();
    });

    function edgesForDay(dayStr: string): DayEdges {
        const cache = cacheRef.value;
        let dayEdges = cache.get(dayStr);
        if (dayEdges) return dayEdges;
        const edges: DayEdges['edges'] = [];
        for (const dayEvent of params.eventsByDay.value[dayStr] ?? []) {
            const ev = dayEvent.event;
            if (ev.isRunning) continue;
            if (!dayEvent.isClippedStart) {
                const time = getLocalizedDayJs(ev.timeEntry.start);
                edges.push({ minutes: wallMinutes(time), time, id: ev.id });
            }
            if (!dayEvent.isClippedEnd && ev.timeEntry.end) {
                const time = getLocalizedDayJs(ev.timeEntry.end);
                edges.push({ minutes: wallMinutes(time), time, id: ev.id });
            }
        }
        dayEdges = { edges };
        cache.set(dayStr, dayEdges);
        return dayEdges;
    }

    function findEdge(dayStr: string, minutes: number, excludeId?: string): SnappedEdge | null {
        const s = params.calendarSettings.value;
        const threshold = (EDGE_SNAP_PX / SLOT_HEIGHT) * s.slotMinutes;
        const { edges } = edgesForDay(dayStr);

        let best: SnappedEdge | null = null;
        let bestDistance = threshold;
        for (const edge of edges) {
            if (edge.id === excludeId) continue;
            const distance = Math.abs(edge.minutes - minutes);
            if (distance <= bestDistance) {
                best = { time: edge.time, minutes: edge.minutes };
                bestDistance = distance;
            }
        }
        return best;
    }

    return { findEdge };
}
