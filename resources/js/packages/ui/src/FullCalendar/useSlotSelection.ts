import { computed, ref, onUnmounted, type Ref, type ComputedRef } from 'vue';
import type { Dayjs } from 'dayjs';
import { getLocalizedDayJsFromMinutes } from '../utils/time';

import type { CalendarSettings } from './calendarSettings';
import { SLOT_HEIGHT } from './calendarTypes';
import type { FindEdge, SnappedEdge } from './useEdgeSnapping';

// A press that doesn't move past this distance is a click, not a drag
const CLICK_SLOP_PX = 4;

export interface ClickSelection {
    dayStr: string;
    start: Dayjs;
    end: Dayjs;
    top: number;
    height: number;
}

export function useSlotSelection(params: {
    calendarSettings: Ref<CalendarSettings>;
    viewDays: ComputedRef<Dayjs[]>;
    totalGridHeight: ComputedRef<number>;
    pixelsToMinutesFromMidnight: (px: number) => number;
    getDayFromClientX: (clientX: number) => string | null;
    clientYToGridPixels: (clientY: number) => number;
    onSelectionComplete: (start: Dayjs, end: Dayjs) => void;
    findEdge?: FindEdge;
    // Grows a selection, e.g. to cover all of the activity it touches
    expandRange?: (start: Dayjs, end: Dayjs) => { start: Dayjs; end: Dayjs };
}) {
    const isSelecting = ref(false);
    const selectionDay = ref<string | null>(null);
    const selectionTop = ref(0);
    const selectionHeight = ref(0);
    const selectionEndDay = ref<string | null>(null);
    const selectionEndTop = ref(0);
    const selectionEndHeight = ref(0);
    // Neighbouring entry edges the selection start (anchor) and cursor stuck to
    const anchorEdge = ref<SnappedEdge | null>(null);
    const cursorEdge = ref<SnappedEdge | null>(null);

    function edgeAt(dayStr: string, gridY: number): SnappedEdge | null {
        if (!params.findEdge) return null;
        return params.findEdge(dayStr, params.pixelsToMinutesFromMidnight(gridY));
    }

    function edgeToPixels(edge: SnappedEdge): number {
        const s = params.calendarSettings.value;
        return ((edge.minutes - s.startHour * 60) / s.slotMinutes) * SLOT_HEIGHT;
    }

    // Non-reactive state
    let selectionStartGridY = 0;
    let selectionStartDay = '';
    let pressX = 0;
    let pressY = 0;
    let hasMoved = false;
    // Range selected on a click instead of a single slot (e.g. a run of activity)
    let clickSelection: ClickSelection | null = null;
    // Press on a click range that hasn't turned into a drag yet
    let pendingClick = false;
    // Range picked by the last click, shown instead of the selection overlay
    const clickedRange = ref<ClickSelection | null>(null);

    /**
     * Starts a selection. With a click range, nothing is drawn until the
     * pointer moves: a click selects that whole range, a drag selects as usual.
     */
    function onSlotPointerDown(e: PointerEvent, clickRange?: ClickSelection) {
        if (e.button !== 0) return;
        const target = e.target as HTMLElement;
        if (target.closest('.fc-event')) return;

        const dateStr = params.getDayFromClientX(e.clientX);
        if (!dateStr) return;

        e.preventDefault();
        pressX = e.clientX;
        pressY = e.clientY;
        hasMoved = false;
        clickSelection = clickRange ?? null;
        clickedRange.value = null;
        pendingClick = !!clickRange;

        if (!pendingClick) beginSelection(dateStr, e.clientY);
        document.addEventListener('pointermove', onSelectionPointerMove);
        document.addEventListener('pointerup', onSelectionPointerUp);
        window.addEventListener('keydown', onSelectionKeyDown, true);
    }

    function removeListeners() {
        document.removeEventListener('pointermove', onSelectionPointerMove);
        document.removeEventListener('pointerup', onSelectionPointerUp);
        window.removeEventListener('keydown', onSelectionKeyDown, true);
    }

    // Escape drops the selection in progress without creating anything. Caught first
    // (window, capture phase) so other Escape shortcuts don't also act on it
    function onSelectionKeyDown(e: KeyboardEvent) {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopImmediatePropagation();
        removeListeners();
        pendingClick = false;
        clickSelection = null;
        isSelecting.value = false;
        clearSelection();
    }

    function beginSelection(dateStr: string, clientY: number) {
        const gridY = params.clientYToGridPixels(clientY);
        const s = params.calendarSettings.value;
        const snapPx = (s.snapMinutes / s.slotMinutes) * SLOT_HEIGHT;
        anchorEdge.value = edgeAt(dateStr, gridY);
        cursorEdge.value = null;
        const snappedY = anchorEdge.value
            ? edgeToPixels(anchorEdge.value)
            : Math.floor(gridY / snapPx) * snapPx;

        selectionStartGridY = snappedY;
        selectionStartDay = dateStr;
        selectionDay.value = dateStr;
        selectionTop.value = snappedY;
        selectionHeight.value = snapPx;
        selectionEndDay.value = null;
        selectionEndTop.value = 0;
        selectionEndHeight.value = 0;
        isSelecting.value = true;
    }

    function onSelectionPointerMove(e: PointerEvent) {
        if (!hasMoved) {
            if (Math.hypot(e.clientX - pressX, e.clientY - pressY) < CLICK_SLOP_PX) return;
            hasMoved = true;
            if (pendingClick) {
                pendingClick = false;
                const dateStr = params.getDayFromClientX(pressX);
                if (dateStr) beginSelection(dateStr, pressY);
            }
        }
        if (!isSelecting.value) return;
        const gridY = params.clientYToGridPixels(e.clientY);
        const s = params.calendarSettings.value;
        const snapPx = (s.snapMinutes / s.slotMinutes) * SLOT_HEIGHT;
        const maxPx = params.totalGridHeight.value;

        const currentDay = params.getDayFromClientX(e.clientX);

        if (currentDay && currentDay !== selectionStartDay) {
            selectionTop.value = selectionStartGridY;
            selectionHeight.value = maxPx - selectionStartGridY;

            selectionEndDay.value = currentDay;
            const snappedEnd = Math.ceil(gridY / snapPx) * snapPx;
            selectionEndTop.value = 0;
            selectionEndHeight.value = Math.max(snapPx, Math.min(snappedEnd, maxPx));
        } else {
            selectionEndDay.value = null;
            cursorEdge.value = edgeAt(selectionStartDay, gridY);
            const edgePx = cursorEdge.value ? edgeToPixels(cursorEdge.value) : null;
            // Selection below the anchor ends at the anchor slot's end unless the anchor is an edge
            const anchorBottom = anchorEdge.value
                ? selectionStartGridY
                : selectionStartGridY + snapPx;

            if (gridY >= selectionStartGridY) {
                const snappedEnd = edgePx ?? Math.ceil(gridY / snapPx) * snapPx;
                selectionTop.value = selectionStartGridY;
                // Exact entry edges can bound a gap shorter than the snap interval.
                const hasShortSnappedRange =
                    (anchorEdge.value || cursorEdge.value) && snappedEnd > selectionStartGridY;
                selectionHeight.value = Math.max(
                    hasShortSnappedRange ? 0 : snapPx,
                    Math.min(snappedEnd - selectionStartGridY, maxPx - selectionStartGridY)
                );
            } else {
                const snappedStart = edgePx ?? Math.floor(gridY / snapPx) * snapPx;
                selectionTop.value = Math.max(0, snappedStart);
                selectionHeight.value = Math.max(
                    anchorEdge.value ? 1 : snapPx,
                    anchorBottom - selectionTop.value
                );
            }
        }
    }

    /**
     * Resolves the current selection to local start/end times. Shared by the
     * pointer-up handler and the live range shown while dragging.
     */
    function computeSelectionTimes(): { start: Dayjs; end: Dayjs } | null {
        const times = computeRawSelectionTimes();
        if (!times || !params.expandRange) return times;
        return params.expandRange(times.start, times.end);
    }

    function computeRawSelectionTimes(): { start: Dayjs; end: Dayjs } | null {
        if (!selectionDay.value) return null;
        const startDay = selectionDay.value;
        const s = params.calendarSettings.value;
        const snap = s.snapMinutes;
        const startMinutes = params.pixelsToMinutesFromMidnight(selectionTop.value);
        const snappedStartMin = Math.floor(startMinutes / snap) * snap;

        if (selectionEndDay.value && selectionEndDay.value !== startDay) {
            const endMinutes = params.pixelsToMinutesFromMidnight(
                selectionEndTop.value + selectionEndHeight.value
            );
            let snappedEndMin = Math.ceil(endMinutes / snap) * snap;
            if (snappedEndMin <= 0) snappedEndMin = snap;

            let startDateStr = startDay;
            let endDateStr = selectionEndDay.value;
            let startMin = snappedStartMin;
            let endMin = snappedEndMin;

            // Normalize: ensure start day is before end day (handle right-to-left selection)
            if (endDateStr < startDateStr) {
                [startDateStr, endDateStr] = [endDateStr, startDateStr];
                // Cursor position on earlier day = bottom of end-day box
                startMin =
                    Math.floor(
                        params.pixelsToMinutesFromMidnight(
                            selectionEndTop.value + selectionEndHeight.value
                        ) / snap
                    ) * snap;
                // Click position on later day = top of start-day box
                endMin =
                    Math.ceil(params.pixelsToMinutesFromMidnight(selectionTop.value) / snap) * snap;
                if (endMin <= 0) endMin = snap;
            }

            return {
                start: getLocalizedDayJsFromMinutes(startDateStr, startMin),
                end: getLocalizedDayJsFromMinutes(endDateStr, endMin),
            };
        }

        const endMinutes = params.pixelsToMinutesFromMidnight(
            selectionTop.value + selectionHeight.value
        );
        let snappedEndMin = Math.ceil(endMinutes / snap) * snap;
        if (snappedEndMin <= snappedStartMin) {
            snappedEndMin = snappedStartMin + snap;
        }
        let start = getLocalizedDayJsFromMinutes(startDay, snappedStartMin);
        let end = getLocalizedDayJsFromMinutes(startDay, snappedEndMin);

        // Use the exact times of neighbouring entries the selection stuck to
        const topPx = selectionTop.value;
        const bottomPx = selectionTop.value + selectionHeight.value;
        for (const edge of [anchorEdge.value, cursorEdge.value]) {
            if (!edge) continue;
            const edgePx = edgeToPixels(edge);
            if (Math.abs(edgePx - topPx) < 0.5) start = edge.time;
            else if (Math.abs(edgePx - bottomPx) < 0.5) end = edge.time;
        }
        if (!end.isAfter(start)) {
            end = getLocalizedDayJsFromMinutes(startDay, snappedEndMin);
            if (!end.isAfter(start)) end = start.add(snap, 'minute');
        }
        return { start, end };
    }

    // Live start/end while selecting, e.g. for a range tooltip
    const liveSelectionRange = computed(() => (isSelecting.value ? computeSelectionTimes() : null));

    function onSelectionPointerUp() {
        removeListeners();

        if (pendingClick && clickSelection) {
            const range = clickSelection;
            pendingClick = false;
            clickSelection = null;
            clickedRange.value = range;
            params.onSelectionComplete(range.start.utc(), range.end.utc());
            return;
        }
        if (!isSelecting.value) return;
        const times = computeSelectionTimes();
        isSelecting.value = false;
        if (!times) return;

        params.onSelectionComplete(times.start.utc(), times.end.utc());
    }

    // Intermediate days between start and end day (excluding both) that need full-height selection
    const selectionIntermediateDays = computed<Set<string>>(() => {
        if (!selectionDay.value || !selectionEndDay.value) return new Set();
        const allDays = params.viewDays.value.map((d) => d.format('YYYY-MM-DD'));
        const startIdx = allDays.indexOf(selectionDay.value);
        const endIdx = allDays.indexOf(selectionEndDay.value);
        if (startIdx < 0 || endIdx < 0) return new Set();
        const minIdx = Math.min(startIdx, endIdx);
        const maxIdx = Math.max(startIdx, endIdx);
        const days = new Set<string>();
        for (let i = minIdx + 1; i < maxIdx; i++) {
            days.add(allDays[i]!);
        }
        return days;
    });

    function clearSelection() {
        selectionDay.value = null;
        selectionEndDay.value = null;
        clickedRange.value = null;
    }

    onUnmounted(removeListeners);

    return {
        isSelecting,
        clickedRange,
        selectionDay,
        selectionTop,
        selectionHeight,
        selectionEndDay,
        selectionEndTop,
        selectionEndHeight,
        selectionIntermediateDays,
        liveSelectionRange,
        onSlotPointerDown,
        clearSelection,
    };
}
