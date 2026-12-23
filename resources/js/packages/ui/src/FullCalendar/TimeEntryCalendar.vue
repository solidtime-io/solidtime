<script setup lang="ts">
import {
    computed,
    ref,
    watch,
    inject,
    type ComputedRef,
    nextTick,
    onMounted,
    onActivated,
    onDeactivated,
    onUnmounted,
} from 'vue';
import { useEventListener, useLocalStorage } from '@vueuse/core';
import { useCssVariable } from '../utils/useCssVariable';
import { useBreaksEnabled } from '../utils/useBreaksEnabled';
import {
    formatHumanReadableDuration,
    getLocalizedDayJs,
    getLocalizedDayJsFromMinutes,
} from '../utils/time';
import { parseActivityPeriods, summarizeActivity, type ActivitySummary } from './activitySummary';
import { LoadingSpinner, TimeEntryCreateModal, TimeEntryEditModal } from '..';
import BreakCreateModal from '../TimeEntry/BreakCreateModal.vue';
import FullCalendarDayHeader from './FullCalendarDayHeader.vue';
import CalendarToolbar from './CalendarToolbar.vue';
import CalendarDayColumn from './CalendarDayColumn.vue';
import SelectionRangeTooltip from './SelectionRangeTooltip.vue';
import type { CalendarSettings } from './calendarSettings';
import {
    ContextMenu,
    ContextMenuContent,
    ContextMenuItem,
    ContextMenuSeparator,
    ContextMenuTrigger,
} from '..';
import {
    PencilIcon,
    DocumentDuplicateIcon,
    TrashIcon,
    ScissorsIcon,
    PlusIcon,
    StopIcon,
    XMarkIcon,
    SparklesIcon,
    CheckIcon,
} from '@heroicons/vue/20/solid';
import { Coffee } from '@lucide/vue';
import type { ActivityPeriod, WindowActivityInPeriod } from './activityTypes';
import {
    SLOT_HEIGHT,
    TIME_AXIS_WIDTH,
    type ActivityBox,
    type ActivityRunRange,
    type DayEvent,
} from './calendarTypes';
import { useCalendarGrid } from './useCalendarGrid';
import { useCalendarNavigation } from './useCalendarNavigation';
import { useCalendarEvents } from './useCalendarEvents';
import { useActivityBoxes } from './useActivityBoxes';
import { useSuggestionBoxes } from './useSuggestionBoxes';
import type { CalendarSuggestion } from './suggestionTypes';
import { useEventDrag } from './useEventDrag';
import { useEventResize } from './useEventResize';
import { useSlotSelection, type ClickSelection } from './useSlotSelection';
import { buildActivityRuns, type ActivityRun } from './activityRuns';
import { useContextMenu } from './useContextMenu';
import { useEdgeSnapping } from './useEdgeSnapping';
import type {
    TimeEntry,
    Project,
    Client,
    Task,
    CreateProjectBody,
    CreateClientBody,
    Tag,
    Organization,
} from '@/packages/api/src';
import type { Dayjs } from 'dayjs';

const emit = defineEmits<{
    // slotMinutes: grid scale, so activity can be grouped to match the grid
    (e: 'dates-change', payload: { start: Dayjs; end: Dayjs; slotMinutes: number }): void;
    (e: 'refresh'): void;
    (e: 'accept-suggestion', suggestion: CalendarSuggestion): void;
    (e: 'dismiss-suggestion', suggestion: CalendarSuggestion): void;
    (e: 'select-suggestion', suggestion: CalendarSuggestion): void;
    (e: 'create-activity-rule', activity: WindowActivityInPeriod): void;
}>();

const props = defineProps<{
    timeEntries: TimeEntry[];
    projects: Project[];
    tasks: Task[];
    clients: Client[];
    tags: Tag[];
    activityPeriods?: ActivityPeriod[];
    suggestions?: CalendarSuggestion[];
    // Offers "Create rule" for activity in the context menu (emits create-activity-rule)
    enableActivityRules?: boolean;
    loading?: boolean;

    enableEstimatedTime: boolean;
    currency: string;
    canCreateProject: boolean;
    organizationBillableRate: number | null;
    // Local date (YYYY-MM-DD) to open the calendar on, e.g. from a "Fix in calendar" deep link
    initialDate?: string | null;
    // Embedded uses (like the time list's suggestions) show one fixed day without the toolbar
    initialView?: 'timeGridWeek' | 'timeGridDay';
    hideToolbar?: boolean;
    // Without the weekday and total row above the grid, e.g. when the day is named elsewhere
    hideDayHeader?: boolean;
    // Day view with activity as a stripe under the events, like in the week view
    compactActivity?: boolean;
    // Outlined and scrolled into view, e.g. the suggestion selected in a list next to it
    highlightedSuggestionId?: string | null;
    // Clicking a suggestion emits select-suggestion instead of opening the create modal
    selectableSuggestions?: boolean;
    // Where to scroll to when the calendar opens, instead of an hour before now
    initialScrollTime?: string | null;

    createTimeEntry: (
        entry: Omit<TimeEntry, 'id' | 'organization_id' | 'user_id'>
    ) => Promise<void>;
    updateTimeEntry: (entry: TimeEntry) => Promise<void>;
    deleteTimeEntry: (timeEntryId: string) => Promise<void>;
    createProject: (project: CreateProjectBody) => Promise<Project | undefined>;
    createClient: (client: CreateClientBody) => Promise<Client | undefined>;
    createTag: (name: string) => Promise<Tag | undefined>;
}>();

const newEventStart = ref<Dayjs | null>(null);
const newEventEnd = ref<Dayjs | null>(null);
const newEventDefaults = ref<{
    description?: string;
    project_id?: string | null;
    task_id?: string | null;
    billable?: boolean;
} | null>(null);
const showCreateBreakModal = ref(false);
const newBreakStart = ref<Dayjs | null>(null);
const newBreakEnd = ref<Dayjs | null>(null);
const showCreateTimeEntryModal = ref<boolean>(false);
const showEditTimeEntryModal = ref<boolean>(false);
const selectedTimeEntry = ref<TimeEntry | null>(null);
const contextMenuOpen = ref(false);

const rootRef = ref<HTMLElement | null>(null);
const scrollerRef = ref<HTMLElement | null>(null);

const calendarSettings = useLocalStorage<CalendarSettings>(
    'solidtime:calendar-settings',
    {
        snapMinutes: 15,
        startHour: 0,
        endHour: 24,
        slotMinutes: 15,
        eventTimeDisplay: 'duration',
        groupActivity: true,
    },
    { mergeDefaults: true }
);

function onSettingsUpdate(newSettings: CalendarSettings) {
    calendarSettings.value = newSettings;
}

const currentTime = ref(getLocalizedDayJs());
let currentTimeInterval: ReturnType<typeof setInterval> | null = null;

const organization = inject<ComputedRef<Organization>>('organization');
const breaksEnabled = useBreaksEnabled();

const {
    slots,
    totalGridHeight,
    formatSlotLabel,
    minutesToPixels,
    pixelsToMinutesFromMidnight,
    timeToMinutesFromMidnight,
    getDayFromClientX,
    clientYToGridPixels,
} = useCalendarGrid(calendarSettings, organization, scrollerRef, rootRef);

const {
    activeView,
    viewDays,
    rangeLabel,
    monthLabel,
    emitDatesChange,
    handlePrev,
    handleNext,
    handleToday,
    handleChangeView,
} = useCalendarNavigation({
    onDatesChange: (payload) =>
        emit('dates-change', { ...payload, slotMinutes: calendarSettings.value.slotMinutes }),
    scrollToCurrentTime: () => scrollToCurrentTime(),
    // Parse as local midnight in the user's timezone — getLocalizedDayJs would
    // treat the bare date as UTC midnight, landing on the previous local day
    // for negative UTC offsets
    initialDate: props.initialDate ? getLocalizedDayJsFromMinutes(props.initialDate, 0) : null,
    initialView: props.initialView,
});

const cssBackground = useCssVariable('--color-bg-background');

const {
    optimisticOverrides,
    calendarEvents,
    eventsByDay,
    dailyTotals,
    dailyBreakTotals,
    isToday,
    nowIndicatorTop,
} = useCalendarEvents({
    timeEntries: () => props.timeEntries,
    projects: () => props.projects,
    clients: () => props.clients,
    tasks: () => props.tasks,
    calendarSettings,
    viewDays,
    currentTime,
    cssBackground,
    minutesToPixels,
    timeToMinutesFromMidnight,
});

const { findEdge } = useEdgeSnapping({ eventsByDay, calendarSettings });

const {
    activityBoxesForDay,
    dayHasActivityStatus,
    getActivityBoxLabel,
    getActivityBoxActivities,
    getActivityPercentage,
    getActivityText,
    getTopActivity,
} = useActivityBoxes({
    activityPeriods: () => props.activityPeriods,
    viewDays,
    calendarSettings,
    minutesToPixels,
});

const { suggestionBoxesForDay, getSuggestionBoxLabel } = useSuggestionBoxes({
    suggestions: () => props.suggestions,
    viewDays,
    calendarSettings,
    minutesToPixels,
});

const { isDragging, dragEventId, dragPreviewsByDay, onEventPointerDown } = useEventDrag({
    calendarSettings,
    viewDays,
    optimisticOverrides,
    updateTimeEntry: (entry) => props.updateTimeEntry(entry),
    emitRefresh: () => emit('refresh'),
    minutesToPixels,
    pixelsToMinutesFromMidnight,
    getDayFromClientX,
    clientYToGridPixels,
    onClickEvent: (ev) => {
        selectedTimeEntry.value = ev.timeEntry;
        showEditTimeEntryModal.value = true;
    },
    findEdge,
});

const {
    isResizing,
    resizeEventId,
    resizeCurrentTop,
    resizeCurrentHeight,
    resizeCrossDayPreviewsByDay,
    resizeLiveDurationSeconds,
    resizeLiveTimes,
    getResizeOriginalDayStr,
    onResizerPointerDown,
} = useEventResize({
    calendarSettings,
    viewDays,
    eventsByDay,
    optimisticOverrides,
    updateTimeEntry: (entry) => props.updateTimeEntry(entry),
    emitRefresh: () => emit('refresh'),
    minutesToPixels,
    pixelsToMinutesFromMidnight,
    getDayFromClientX,
    clientYToGridPixels,
    findEdge,
});

const {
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
} = useSlotSelection({
    calendarSettings,
    viewDays,
    totalGridHeight,
    pixelsToMinutesFromMidnight,
    getDayFromClientX,
    clientYToGridPixels,
    onSelectionComplete: (start, end) => {
        newEventStart.value = start;
        newEventEnd.value = end;
        showCreateTimeEntryModal.value = true;
    },
    findEdge,
    expandRange: expandToActivity,
});

const {
    contextMenuTimeEntry,
    handleCalendarContextMenu,
    handleContextEdit,
    handleContextDuplicate,
    handleContextDelete,
    handleContextSplit,
    handleContextStop,
    handleContextDiscard,
    handleContextCreate,
    handleContextCreateBreak,
} = useContextMenu({
    calendarSettings,
    calendarEvents,
    pixelsToMinutesFromMidnight,
    getDayFromClientX,
    clientYToGridPixels,
    createTimeEntry: (entry) => props.createTimeEntry(entry),
    updateTimeEntry: (entry) => props.updateTimeEntry(entry),
    deleteTimeEntry: (id) => props.deleteTimeEntry(id),
    onEditEvent: (entry) => {
        selectedTimeEntry.value = entry;
        showEditTimeEntryModal.value = true;
    },
    onCreateEvent: (start, end) => {
        newEventStart.value = start;
        newEventEnd.value = end;
        showCreateTimeEntryModal.value = true;
    },
    onCreateBreak: (start, end) => {
        newBreakStart.value = start;
        newBreakEnd.value = end;
        showCreateBreakModal.value = true;
    },
    emitRefresh: () => emit('refresh'),
});

// The suggestion that was right-clicked, offered as add, edit or dismiss
const contextMenuSuggestion = ref<CalendarSuggestion | null>(null);

// Apps of the activity box that was right-clicked, offered as "Create rule for ..."
const contextMenuActivities = ref<WindowActivityInPeriod[]>([]);

function onActivityContextMenu(box: ActivityBox) {
    contextMenuActivities.value = [...(box.period.windowActivities ?? [])]
        .sort((a, b) => b.count - a.count)
        .filter(
            (activity, index, list) =>
                list.findIndex((other) => other.appName === activity.appName) === index
        )
        .slice(0, 3);
}

function onCalendarContextMenu(e: MouseEvent) {
    // The activity box handler runs first; anything else clears its apps
    if (!(e.target as HTMLElement).closest('.activity-run')) {
        contextMenuActivities.value = [];
    }
    if (!(e.target as HTMLElement).closest('.fc-suggestion')) {
        contextMenuSuggestion.value = null;
    }
    handleCalendarContextMenu(e);
}

// Whether the current press landed while a menu or popover was open. That press only
// closes it, so the click that follows mustn't act on a suggestion. Set in the
// capture phase, before the layer reacts to the press and closes, and cleared once
// the click (or keypress) has been handled, so it never outlives that one press.
let pressClosedLayer = false;
useEventListener(
    document,
    'pointerdown',
    () => {
        pressClosedLayer = contextMenuOpen.value || hasOpenLayer();
    },
    { capture: true }
);
for (const type of ['click', 'keydown'] as const) {
    useEventListener(
        document,
        type,
        () => {
            setTimeout(() => (pressClosedLayer = false));
        },
        { capture: true }
    );
}

function acceptSuggestion(suggestion: CalendarSuggestion) {
    if (pressClosedLayer) return;
    emit('accept-suggestion', suggestion);
}

function dismissSuggestion(suggestion: CalendarSuggestion) {
    if (pressClosedLayer) return;
    emit('dismiss-suggestion', suggestion);
}

function openSuggestion(suggestion: CalendarSuggestion) {
    if (pressClosedLayer) return;
    if (props.selectableSuggestions) emit('select-suggestion', suggestion);
    else openSuggestionModal(suggestion);
}

// The activity a suggestion is based on, shown in its card and when hovering it.
// Summarized once per change of the suggestions or activity, not on every render.
const parsedActivityPeriods = computed(() => parseActivityPeriods(props.activityPeriods ?? []));

const suggestionActivity = computed(() => {
    const byId = new Map<string, { summary: ActivitySummary; activeLabel: string }>();
    for (const suggestion of props.suggestions ?? []) {
        const summary = summarizeActivity(
            parsedActivityPeriods.value,
            Date.parse(suggestion.start),
            Date.parse(suggestion.end)
        );
        byId.set(suggestion.id, {
            summary,
            activeLabel: formatHumanReadableDuration(
                Math.round(summary.activeSeconds),
                organization?.value?.interval_format,
                organization?.value?.number_format
            ),
        });
    }
    return byId;
});

const NO_SUGGESTION_ACTIVITY = {
    summary: { activeSeconds: 0, activities: [] },
    activeLabel: '',
};

function getSuggestionActivity(suggestion: CalendarSuggestion) {
    return suggestionActivity.value.get(suggestion.id) ?? NO_SUGGESTION_ACTIVITY;
}

// Opens the create modal prefilled with the suggestion
function openSuggestionModal(suggestion: CalendarSuggestion) {
    newEventStart.value = getLocalizedDayJs(suggestion.start);
    newEventEnd.value = getLocalizedDayJs(suggestion.end);
    newEventDefaults.value = {
        description: suggestion.description,
        project_id: suggestion.projectId ?? null,
        task_id: suggestion.taskId ?? null,
        billable: suggestion.billable,
    };
    showCreateTimeEntryModal.value = true;
}

// Shared empty lists so days without entries keep a stable prop
const NO_DAY_EVENTS: never[] = [];
const NO_ACTIVITY_RUNS: ActivityRun[] = [];

// The day view gives activity its own column unless compactActivity asks for the stripe
const expandsActivity = computed(
    () => activeView.value === 'timeGridDay' && !props.compactActivity
);

// Activity grouped into runs per day, shared by the day columns and selection
const activityRunsByDay = computed<Record<string, ActivityRun[]>>(() => {
    const byDay: Record<string, ActivityRun[]> = {};
    const isDayView = expandsActivity.value;
    for (const day of viewDays.value) {
        const dayStr = day.format('YYYY-MM-DD');
        byDay[dayStr] = buildActivityRuns({
            boxes: activityBoxesForDay(dayStr),
            dayEvents: eventsByDay.value[dayStr] || NO_DAY_EVENTS,
            suggestionBoxes: suggestionBoxesForDay(dayStr),
            getTopActivity,
            isDayView,
            groupSameApp: calendarSettings.value.groupActivity,
        });
    }
    return byDay;
});

/**
 * A selection that touches activity grows to cover those runs entirely, so a
 * drag from inside a block includes all of it. Idle time doesn't count, and it
 * never grows past the edge of a neighbouring time entry.
 */
function expandToActivity(start: Dayjs, end: Dayjs): { start: Dayjs; end: Dayjs } {
    let startMs = start.valueOf();
    let endMs = end.valueOf();
    // Growing stops at neighbouring entries, so the new entry never overlaps them
    let minStartMs = -Infinity;
    let maxEndMs = Infinity;
    for (const ev of calendarEvents.value) {
        const entryStart = Date.parse(ev.timeEntry.start);
        const entryEnd = ev.timeEntry.end ? Date.parse(ev.timeEntry.end) : Date.now();
        if (entryEnd <= startMs) minStartMs = Math.max(minStartMs, entryEnd);
        else if (entryStart >= endMs) maxEndMs = Math.min(maxEndMs, entryStart);
    }
    for (const [dayStr, runs] of Object.entries(activityRunsByDay.value)) {
        const dayStartMs = getLocalizedDayJsFromMinutes(dayStr, 0).valueOf();
        const dayEndMs = getLocalizedDayJsFromMinutes(dayStr, 24 * 60).valueOf();
        if (dayEndMs <= start.valueOf() || dayStartMs >= end.valueOf()) continue;
        for (const run of runs) {
            if (run.kind === 'idle') continue;
            const runStart = Math.max(Date.parse(run.summary.period.start), dayStartMs);
            const runEnd = Math.min(Date.parse(run.summary.period.end), dayEndMs);
            if (runStart >= end.valueOf() || runEnd <= start.valueOf()) continue;
            startMs = Math.min(startMs, Math.max(runStart, minStartMs));
            endMs = Math.max(endMs, Math.min(runEnd, maxEndMs));
        }
    }
    if (startMs === start.valueOf() && endMs === end.valueOf()) return { start, end };
    return {
        start: getLocalizedDayJs(new Date(startMs).toISOString()),
        end: getLocalizedDayJs(new Date(endMs).toISOString()),
    };
}

// Pixel range of the selection per day column, used to highlight the activity under it.
// Columns outside the selection get null, so they don't re-render while dragging.
const selectionRangesByDay = computed<Record<string, { top: number; height: number }>>(() => {
    const ranges: Record<string, { top: number; height: number }> = {};
    if (!isSelecting.value && !showCreateTimeEntryModal.value) return ranges;
    // A clicked activity run highlights itself instead of drawing a selection
    if (clickedRange.value) {
        ranges[clickedRange.value.dayStr] = {
            top: clickedRange.value.top,
            height: clickedRange.value.height,
        };
        return ranges;
    }
    if (selectionDay.value) {
        ranges[selectionDay.value] = { top: selectionTop.value, height: selectionHeight.value };
    }
    if (selectionEndDay.value) {
        ranges[selectionEndDay.value] = {
            top: selectionEndTop.value,
            height: selectionEndHeight.value,
        };
    }
    for (const dayStr of selectionIntermediateDays.value) {
        ranges[dayStr] = { top: 0, height: totalGridHeight.value };
    }
    return ranges;
});

watch(showCreateTimeEntryModal, (value) => {
    if (!value) {
        newEventStart.value = null;
        newEventEnd.value = null;
        newEventDefaults.value = null;
        clearSelection();
        emit('refresh');
    }
});

watch(showCreateBreakModal, (value) => {
    if (!value) {
        newBreakStart.value = null;
        newBreakEnd.value = null;
        emit('refresh');
    }
});

watch(showEditTimeEntryModal, (value) => {
    if (!value) {
        selectedTimeEntry.value = null;
        emit('refresh');
    }
});

/**
 * Guards slot pointer-down so that clicks which dismiss an open Reka UI
 * layer (context menu, popover, dialog) don't simultaneously start a
 * new time-entry selection on the calendar grid.
 *
 * Because Reka's DismissableLayer registers its document-level
 * `pointerdown` listener *without* capture, it fires AFTER the
 * calendar grid's own handler. That means when this guard runs,
 * `contextMenuOpen` (and modal refs) still reflect the *open* state.
 */
// An open popover, menu or select (any dismissable layer but a tooltip): a
// press on the grid only closes it, it doesn't start a selection
// A layer that contains the calendar (like a modal it's shown in) doesn't count
function hasOpenLayer(): boolean {
    const layers = document.querySelectorAll(
        '[data-dismissable-layer]:not(:has([role="tooltip"]))'
    );
    return Array.from(layers).some((layer) => !rootRef.value || !layer.contains(rootRef.value));
}

function guardedSlotPointerDown(e: PointerEvent, clickRange?: ClickSelection) {
    // Suggestions handle their own clicks. Their presses still reach the document,
    // so an open menu or popover sees them and closes.
    if ((e.target as HTMLElement).closest('.fc-suggestion')) return;
    if (contextMenuOpen.value) return;
    if (showCreateTimeEntryModal.value || showEditTimeEntryModal.value) return;
    if (hasOpenLayer()) return;
    onSlotPointerDown(e, clickRange);
}

// Clicking activity selects its whole run, clipped to that day
function onActivityPointerDown(e: PointerEvent, range: ActivityRunRange) {
    const dayStart = getLocalizedDayJsFromMinutes(range.dateStr, 0);
    const dayEnd = dayStart.add(1, 'day');
    const start = getLocalizedDayJs(range.start);
    const end = getLocalizedDayJs(range.end);
    guardedSlotPointerDown(e, {
        dayStr: range.dateStr,
        start: start.isBefore(dayStart) ? dayStart : start,
        end: end.isAfter(dayEnd) ? dayEnd : end,
        top: range.top,
        height: range.height,
    });
}

// Brings the highlighted suggestion into view unless it already is
watch(
    () => props.highlightedSuggestionId,
    (id) => {
        const scroller = scrollerRef.value;
        const suggestion = props.suggestions?.find((candidate) => candidate.id === id);
        if (!scroller || !suggestion) return;
        const start = getLocalizedDayJs(suggestion.start);
        const minutes = start.hour() * 60 + start.minute() - calendarSettings.value.startHour * 60;
        const top = minutesToPixels(Math.max(0, minutes));
        const bottom =
            top + minutesToPixels(getLocalizedDayJs(suggestion.end).diff(start, 'minute'));
        if (top < scroller.scrollTop || bottom > scroller.scrollTop + scroller.clientHeight) {
            scroller.scrollTo({ top: Math.max(0, top - 32), behavior: 'smooth' });
        }
    }
);

const scrollToCurrentTime = () => {
    nextTick(() => {
        if (!scrollerRef.value) return;
        if (props.initialScrollTime) {
            const time = getLocalizedDayJs(props.initialScrollTime).subtract(1, 'hour');
            const minutes =
                time.hour() * 60 + time.minute() - calendarSettings.value.startHour * 60;
            scrollerRef.value.scrollTop = minutesToPixels(Math.max(0, minutes));
            return;
        }
        const now = getLocalizedDayJs();
        const oneHourBefore = now.subtract(1, 'hour');
        const s = calendarSettings.value;
        const startMin = s.startHour * 60;

        const targetMinutes = now.isSame(oneHourBefore, 'day')
            ? oneHourBefore.hour() * 60 + oneHourBefore.minute()
            : now.hour() * 60 + now.minute();

        const scrollTop = minutesToPixels(Math.max(0, targetMinutes - startMin));
        scrollerRef.value.scrollTop = scrollTop;
    });
};

watch(
    () => props.timeEntries,
    () => {
        if (optimisticOverrides.value.size > 0) {
            optimisticOverrides.value = new Map();
        }
    }
);

watch(
    calendarSettings,
    () => {
        emitDatesChange();
    },
    { deep: true }
);

let hasScrolledOnLoad = false;

watch(
    () => props.loading,
    (loading) => {
        if (!loading && !hasScrolledOnLoad) {
            hasScrolledOnLoad = true;
            scrollToCurrentTime();
        }
    }
);

onMounted(() => {
    scrollToCurrentTime();
    emitDatesChange();
    currentTimeInterval = setInterval(() => {
        currentTime.value = getLocalizedDayJs();
    }, 60000);
});

onActivated(() => {
    scrollToCurrentTime();
});

onDeactivated(() => {
    contextMenuOpen.value = false;
});

onUnmounted(() => {
    if (currentTimeInterval) {
        clearInterval(currentTimeInterval);
        currentTimeInterval = null;
    }
});

function getEventStyle(dayEvent: DayEvent, dayStr: string): Record<string, string> {
    const ev = dayEvent.event;
    const isResizeTarget = resizeEventId.value === ev.id;

    let top = dayEvent.top;
    let height = dayEvent.height;
    const left = dayEvent.left;
    const width = dayEvent.width;
    let zIndex = '1';

    if (isResizeTarget) {
        const isOnResizeOriginDay = dayStr === getResizeOriginalDayStr();
        if (isOnResizeOriginDay) {
            top = resizeCurrentTop.value;
            height = resizeCurrentHeight.value;
            zIndex = '100';
        }
    }

    return {
        position: 'absolute',
        top: `${top}px`,
        height: `${height}px`,
        left,
        width,
        backgroundColor: ev.backgroundColor,
        borderColor: ev.borderColor,
        zIndex,
    };
}

function getEventOpacityClass(dayEvent: DayEvent, dayStr: string): string {
    const ev = dayEvent.event;
    const isDragTarget = isDragging.value && dragEventId.value === ev.id;
    const isResizeTarget = resizeEventId.value === ev.id;

    if (isDragTarget) return 'opacity-30';

    if (isResizeTarget) {
        const isOnResizeOriginDay = dayStr === getResizeOriginalDayStr();
        if (!isOnResizeOriginDay) return 'opacity-50';
        return 'opacity-100';
    }

    return 'opacity-90 hover:opacity-100';
}

function getEventDurationSeconds(dayEvent: DayEvent, dayStr: string): number {
    const ev = dayEvent.event;
    const isResizeTarget = resizeEventId.value === ev.id;

    if (
        isResizeTarget &&
        dayStr === getResizeOriginalDayStr() &&
        resizeLiveDurationSeconds.value !== null
    ) {
        return resizeLiveDurationSeconds.value;
    }

    return ev.durationMinutes * 60;
}

// Start/end shown in the box when the "start - end" display is on; follows a live resize
function getEventTimeRange(
    dayEvent: DayEvent,
    dayStr: string
): { start: string; end: string | null } {
    const ev = dayEvent.event;
    if (
        resizeEventId.value === ev.id &&
        dayStr === getResizeOriginalDayStr() &&
        resizeLiveTimes.value
    ) {
        return {
            start: resizeLiveTimes.value.start.utc().format(),
            end: ev.isRunning ? null : resizeLiveTimes.value.end.utc().format(),
        };
    }
    return { start: ev.timeEntry.start, end: ev.timeEntry.end };
}
</script>

<template>
    <div class="w-full relative h-full flex-1 flex flex-col overflow-hidden min-h-0">
        <div v-if="loading" class="flex items-center justify-center h-full">
            <div class="flex flex-col items-center">
                <LoadingSpinner class="ml-0 mr-0" />
                <span class="py-3 font-medium text-sm text-muted-foreground text-center"
                    >Loading calendar</span
                >
            </div>
        </div>

        <TimeEntryCreateModal
            v-model:show="showCreateTimeEntryModal"
            :enable-estimated-time="enableEstimatedTime"
            :create-time-entry="createTimeEntry"
            :create-client="createClient"
            :create-project="createProject"
            :create-tag="createTag"
            :currency="currency"
            :can-create-project="canCreateProject"
            :organization-billable-rate="organizationBillableRate"
            :tags="tags as any"
            :projects="projects"
            :tasks="tasks"
            :clients="clients"
            :start="newEventStart ? newEventStart.toISOString() : undefined"
            :end="newEventEnd ? newEventEnd.toISOString() : undefined"
            :defaults="newEventDefaults" />

        <BreakCreateModal
            v-model:show="showCreateBreakModal"
            :create-time-entry="createTimeEntry"
            :start="newBreakStart ? newBreakStart.toISOString() : undefined"
            :end="newBreakEnd ? newBreakEnd.toISOString() : undefined" />

        <TimeEntryEditModal
            v-model:show="showEditTimeEntryModal"
            :time-entry="selectedTimeEntry as any"
            :enable-estimated-time="enableEstimatedTime"
            :update-time-entry="updateTimeEntry"
            :delete-time-entry="deleteTimeEntry"
            :create-client="createClient"
            :create-project="createProject"
            :create-tag="createTag"
            :tags="tags as any"
            :projects="projects"
            :tasks="tasks"
            :clients="clients"
            :currency="currency"
            :can-create-project="canCreateProject"
            :organization-billable-rate="organizationBillableRate" />

        <template v-if="!loading">
            <CalendarToolbar
                v-if="!hideToolbar"
                :range-label="rangeLabel"
                :month-label="monthLabel"
                :active-view="activeView"
                :settings="calendarSettings"
                :show-activity-setting="activityPeriods !== undefined"
                @prev="handlePrev"
                @next="handleNext"
                @today="handleToday"
                @change-view="handleChangeView"
                @update:settings="onSettingsUpdate" />

            <ContextMenu v-model:open="contextMenuOpen">
                <ContextMenuTrigger
                    as="div"
                    class="flex-1 min-h-0"
                    @contextmenu="onCalendarContextMenu">
                    <div
                        ref="rootRef"
                        class="fc h-full flex flex-col bg-default-background text-foreground font-inherit border border-border border-l-transparent border-t-transparent overflow-hidden">
                        <div
                            v-if="!hideDayHeader"
                            class="fc-header-scroll flex border-b border-border shrink-0 sticky top-0 z-10 bg-default-background">
                            <div
                                class="shrink-0 bg-default-background"
                                :style="{
                                    width: TIME_AXIS_WIDTH + 'px',
                                    minWidth: TIME_AXIS_WIDTH + 'px',
                                }"></div>
                            <div
                                class="grid flex-1 min-w-0"
                                :style="{
                                    gridTemplateColumns: 'repeat(' + viewDays.length + ', 1fr)',
                                }">
                                <div
                                    v-for="day in viewDays"
                                    :key="day.format('YYYY-MM-DD')"
                                    class="fc-col-header-cell px-2 py-3 bg-default-background text-center"
                                    :class="{
                                        'bg-secondary': isToday(day),
                                        'fc-day-today': isToday(day),
                                    }"
                                    :data-date="day.format('YYYY-MM-DD')">
                                    <FullCalendarDayHeader
                                        :date="day"
                                        :is-today="isToday(day)"
                                        :total-seconds="dailyTotals[day.format('YYYY-MM-DD')] || 0"
                                        :break-seconds="
                                            dailyBreakTotals[day.format('YYYY-MM-DD')] || 0
                                        " />
                                </div>
                            </div>
                        </div>

                        <div ref="scrollerRef" class="fc-scroller">
                            <div class="flex min-w-0">
                                <div
                                    class="shrink-0 bg-default-background border-r border-border"
                                    :style="{
                                        width: TIME_AXIS_WIDTH + 'px',
                                        minWidth: TIME_AXIS_WIDTH + 'px',
                                    }">
                                    <div
                                        v-for="slot in slots"
                                        :key="slot.time"
                                        class="fc-timegrid-slot fc-timegrid-slot-label relative text-right border-t border-border pr-1.5 pt-2 box-border"
                                        :class="{
                                            'fc-timegrid-slot-minor border-t-transparent':
                                                !slot.isHour,
                                        }"
                                        :data-time="slot.time"
                                        :style="{ height: SLOT_HEIGHT + 'px' }">
                                        <span
                                            v-if="slot.isHour"
                                            class="fc-timegrid-slot-label-cushion text-[0.8125rem] text-muted-foreground leading-none block font-light">
                                            {{ formatSlotLabel(slot.minutes / 60) }}
                                        </span>
                                    </div>
                                </div>

                                <div
                                    class="flex-1 min-w-0 relative"
                                    @pointerdown="guardedSlotPointerDown($event)">
                                    <div
                                        class="bg-default-background relative"
                                        :style="{ height: totalGridHeight + 'px' }">
                                        <div
                                            class="absolute inset-0 grid"
                                            :style="{
                                                gridTemplateColumns:
                                                    'repeat(' + viewDays.length + ', 1fr)',
                                            }">
                                            <div
                                                v-for="day in viewDays"
                                                :key="'bg-' + day.format('YYYY-MM-DD')"
                                                :style="
                                                    isToday(day)
                                                        ? {
                                                              backgroundColor:
                                                                  'var(--theme-color-default-background)',
                                                          }
                                                        : undefined
                                                " />
                                        </div>
                                        <div
                                            v-for="slot in slots"
                                            :key="'lane-' + slot.time"
                                            class="fc-timegrid-slot fc-timegrid-slot-lane border-t border-border box-border relative"
                                            :class="{
                                                'fc-timegrid-slot-minor border-dotted':
                                                    !slot.isHour,
                                            }"
                                            :data-time="slot.time"
                                            :style="{ height: SLOT_HEIGHT + 'px' }"></div>
                                    </div>
                                    <div
                                        class="grid absolute inset-0 pointer-events-none min-w-0"
                                        :style="{
                                            gridTemplateColumns:
                                                'repeat(' + viewDays.length + ', 1fr)',
                                        }">
                                        <CalendarDayColumn
                                            v-for="day in viewDays"
                                            :key="day.format('YYYY-MM-DD')"
                                            :day-str="day.format('YYYY-MM-DD')"
                                            :total-grid-height="totalGridHeight"
                                            :has-activity-status="
                                                dayHasActivityStatus(day.format('YYYY-MM-DD'))
                                            "
                                            :day-events="
                                                eventsByDay[day.format('YYYY-MM-DD')] ||
                                                NO_DAY_EVENTS
                                            "
                                            :get-event-style="getEventStyle"
                                            :get-event-opacity-class="getEventOpacityClass"
                                            :get-event-duration-seconds="getEventDurationSeconds"
                                            :get-event-time-range="getEventTimeRange"
                                            :event-time-display="calendarSettings.eventTimeDisplay"
                                            :is-dragging="isDragging"
                                            :drag-event-id="dragEventId"
                                            :drag-preview="
                                                dragPreviewsByDay[day.format('YYYY-MM-DD')]
                                            "
                                            :resize-event-id="resizeEventId"
                                            :resize-cross-day-preview="
                                                isResizing
                                                    ? resizeCrossDayPreviewsByDay[
                                                          day.format('YYYY-MM-DD')
                                                      ]
                                                    : undefined
                                            "
                                            :show-now-indicator="
                                                isToday(day) && nowIndicatorTop >= 0
                                            "
                                            :now-indicator-top="nowIndicatorTop"
                                            :suggestion-boxes="
                                                suggestionBoxesForDay(day.format('YYYY-MM-DD'))
                                            "
                                            :get-suggestion-box-label="getSuggestionBoxLabel"
                                            :get-suggestion-activity="getSuggestionActivity"
                                            :activity-runs="
                                                activityRunsByDay[day.format('YYYY-MM-DD')] ??
                                                NO_ACTIVITY_RUNS
                                            "
                                            :get-activity-box-label="getActivityBoxLabel"
                                            :get-activity-box-activities="getActivityBoxActivities"
                                            :get-activity-percentage="getActivityPercentage"
                                            :get-activity-text="getActivityText"
                                            :is-day-view="expandsActivity"
                                            :highlighted-suggestion-id="highlightedSuggestionId"
                                            :show-selection="
                                                isSelecting || showCreateTimeEntryModal
                                            "
                                            :is-selection-start="
                                                selectionDay === day.format('YYYY-MM-DD')
                                            "
                                            :is-selection-intermediate="
                                                selectionIntermediateDays.has(
                                                    day.format('YYYY-MM-DD')
                                                )
                                            "
                                            :is-selection-end="
                                                selectionEndDay === day.format('YYYY-MM-DD')
                                            "
                                            :selection-top="
                                                selectionDay === day.format('YYYY-MM-DD')
                                                    ? selectionTop
                                                    : 0
                                            "
                                            :selection-height="
                                                selectionDay === day.format('YYYY-MM-DD')
                                                    ? selectionHeight
                                                    : 0
                                            "
                                            :selection-end-top="
                                                selectionEndDay === day.format('YYYY-MM-DD')
                                                    ? selectionEndTop
                                                    : 0
                                            "
                                            :selection-end-height="
                                                selectionEndDay === day.format('YYYY-MM-DD')
                                                    ? selectionEndHeight
                                                    : 0
                                            "
                                            :selection-range="
                                                selectionRangesByDay[day.format('YYYY-MM-DD')] ??
                                                null
                                            "
                                            @activity-pointerdown="onActivityPointerDown"
                                            @accept-suggestion="acceptSuggestion"
                                            @dismiss-suggestion="dismissSuggestion"
                                            @open-suggestion="openSuggestion"
                                            @suggestion-contextmenu="
                                                (suggestion) => (contextMenuSuggestion = suggestion)
                                            "
                                            @activity-contextmenu="onActivityContextMenu"
                                            @event-pointerdown="
                                                (e, dayEvent) =>
                                                    onEventPointerDown(e, dayEvent.event, dayEvent)
                                            "
                                            @event-keydown-enter="
                                                (dayEvent) => {
                                                    selectedTimeEntry = dayEvent.event.timeEntry;
                                                    showEditTimeEntryModal = true;
                                                }
                                            "
                                            @resizer-pointerdown="
                                                (e, dayEvent, edge, dayStr) =>
                                                    onResizerPointerDown(
                                                        e,
                                                        dayEvent.event,
                                                        dayEvent,
                                                        edge,
                                                        dayStr
                                                    )
                                            " />
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </ContextMenuTrigger>

                <ContextMenuContent class="min-w-[160px]">
                    <template v-if="contextMenuSuggestion">
                        <ContextMenuItem
                            class="space-x-3"
                            data-testid="calendar_suggestion_menu_accept"
                            @select="emit('accept-suggestion', contextMenuSuggestion)">
                            <CheckIcon class="w-4 h-4 text-icon-default" />
                            <span>Add Time Entry</span>
                        </ContextMenuItem>
                        <ContextMenuItem
                            class="space-x-3"
                            data-testid="calendar_suggestion_menu_edit"
                            @select="openSuggestionModal(contextMenuSuggestion)">
                            <PencilIcon class="w-4 h-4 text-icon-default" />
                            <span>Edit and Add</span>
                        </ContextMenuItem>
                        <ContextMenuSeparator />
                        <ContextMenuItem
                            class="space-x-3"
                            data-testid="calendar_suggestion_menu_dismiss"
                            @select="emit('dismiss-suggestion', contextMenuSuggestion)">
                            <XMarkIcon class="w-4 h-4 text-icon-default" />
                            <span>Dismiss</span>
                        </ContextMenuItem>
                    </template>
                    <template v-else-if="contextMenuTimeEntry && contextMenuTimeEntry.end !== null">
                        <ContextMenuItem class="space-x-3" @select="handleContextEdit()">
                            <PencilIcon class="w-4 h-4 text-icon-default" />
                            <span>Edit</span>
                        </ContextMenuItem>
                        <!-- Duplicate/Split create a new entry of the same type, which the
                             server rejects for breaks when breaks are disabled -->
                        <ContextMenuItem
                            v-if="contextMenuTimeEntry.type !== 'break' || breaksEnabled"
                            class="space-x-3"
                            @select="handleContextDuplicate()">
                            <DocumentDuplicateIcon class="w-4 h-4 text-icon-default" />
                            <span>Duplicate</span>
                        </ContextMenuItem>
                        <ContextMenuItem
                            v-if="contextMenuTimeEntry.type !== 'break' || breaksEnabled"
                            class="space-x-3"
                            @select="handleContextSplit()">
                            <ScissorsIcon class="w-4 h-4 text-icon-default" />
                            <span>Split</span>
                        </ContextMenuItem>
                        <ContextMenuSeparator />
                        <ContextMenuItem
                            class="space-x-3 text-destructive"
                            @select="handleContextDelete()">
                            <TrashIcon class="w-4 h-4 text-icon-default" />
                            <span>Delete</span>
                        </ContextMenuItem>
                    </template>
                    <template v-else-if="contextMenuTimeEntry && contextMenuTimeEntry.end === null">
                        <ContextMenuItem class="space-x-3" @select="handleContextStop()">
                            <StopIcon class="w-4 h-4 text-icon-default" />
                            <span>Stop</span>
                        </ContextMenuItem>
                        <ContextMenuSeparator />
                        <ContextMenuItem
                            class="space-x-3 text-destructive"
                            @select="handleContextDiscard()">
                            <XMarkIcon class="w-4 h-4 text-icon-default" />
                            <span>Discard</span>
                        </ContextMenuItem>
                    </template>
                    <template v-else>
                        <ContextMenuItem class="space-x-3" @select="handleContextCreate()">
                            <PlusIcon class="w-4 h-4 text-icon-default" />
                            <span>Create Time Entry</span>
                        </ContextMenuItem>
                        <ContextMenuItem
                            v-if="breaksEnabled"
                            class="space-x-3"
                            @select="handleContextCreateBreak()">
                            <Coffee class="w-4 h-4 text-icon-default" />
                            <span>Add Break</span>
                        </ContextMenuItem>
                        <template v-if="enableActivityRules && contextMenuActivities.length">
                            <ContextMenuSeparator />
                            <ContextMenuItem
                                v-for="activity in contextMenuActivities"
                                :key="activity.appName"
                                class="space-x-3"
                                data-testid="calendar_create_activity_rule"
                                @select="emit('create-activity-rule', activity)">
                                <SparklesIcon class="w-4 h-4 text-icon-default" />
                                <span class="truncate max-w-[220px]"
                                    >Create rule for {{ activity.appName }}</span
                                >
                            </ContextMenuItem>
                        </template>
                    </template>
                </ContextMenuContent>
            </ContextMenu>

            <SelectionRangeTooltip
                v-if="isSelecting && liveSelectionRange"
                :start="liveSelectionRange.start"
                :end="liveSelectionRange.end"
                :activity-periods="activityPeriods ?? []" />
        </template>
    </div>
</template>

<style scoped>
.fc-header-scroll {
    overflow-y: auto;
    scrollbar-width: thin;
    scrollbar-gutter: stable;
    scrollbar-color: transparent transparent;
}
.fc-header-scroll::-webkit-scrollbar {
    width: 8px;
}
.fc-header-scroll::-webkit-scrollbar-track {
    background: transparent;
}
.fc-header-scroll::-webkit-scrollbar-thumb {
    background-color: transparent;
}

.fc-scroller {
    overflow-y: auto;
    flex: 1;
    min-height: 0;
    scrollbar-width: thin;
    scrollbar-color: var(--muted-foreground) transparent;
    scrollbar-gutter: stable;
}
.fc-scroller::-webkit-scrollbar {
    width: 8px;
}
.fc-scroller::-webkit-scrollbar-track {
    background: transparent;
}
.fc-scroller::-webkit-scrollbar-thumb {
    background-color: var(--muted-foreground);
    border-radius: 4px;
}
.fc-scroller::-webkit-scrollbar-thumb:hover {
    background-color: var(--foreground);
}
</style>

<style>
body.fc-resizing-active,
body.fc-resizing-active * {
    cursor: row-resize !important;
}
</style>
