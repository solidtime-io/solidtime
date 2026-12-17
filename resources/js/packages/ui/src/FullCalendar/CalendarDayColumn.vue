<script setup lang="ts">
import { computed } from 'vue';
import FullCalendarEventContent from './FullCalendarEventContent.vue';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '..';
import type { DayEvent, ActivityBox, ActivityRunRange, SuggestionBox } from './calendarTypes';
import type { WindowActivityInPeriod } from './activityTypes';
import { overlaps, type ActivityRun } from './activityRuns';
import ActivitySummaryList from './ActivitySummaryList.vue';
import type { ActivitySummary } from './activitySummary';
import type { CalendarSuggestion } from './suggestionTypes';
import type { EventTimeDisplay } from './calendarSettings';
import { CheckIcon, XMarkIcon } from '@heroicons/vue/20/solid';

const props = defineProps<{
    dayStr: string;
    totalGridHeight: number;
    hasActivityStatus: boolean;

    // Events
    dayEvents: DayEvent[];
    getEventStyle: (dayEvent: DayEvent, dayStr: string) => Record<string, string>;
    getEventOpacityClass: (dayEvent: DayEvent, dayStr: string) => string;
    getEventDurationSeconds: (dayEvent: DayEvent, dayStr: string) => number;
    getEventTimeRange: (
        dayEvent: DayEvent,
        dayStr: string
    ) => { start: string; end: string | null };
    eventTimeDisplay: EventTimeDisplay;

    // Drag state
    isDragging: boolean;
    dragEventId: string | null;
    dragPreview: Record<string, string> | undefined;

    // Resize state
    resizeEventId: string | null;
    resizeCrossDayPreview: Record<string, string> | undefined;

    // Now indicator
    showNowIndicator: boolean;
    nowIndicatorTop: number;

    // Suggestions
    suggestionBoxes: SuggestionBox[];
    // Outlined, e.g. the suggestion selected in a list next to the calendar
    highlightedSuggestionId?: string | null;
    getSuggestionBoxLabel: (box: SuggestionBox) => string;
    getSuggestionActivity: (suggestion: CalendarSuggestion) => {
        summary: ActivitySummary;
        activeLabel: string;
    };

    // Activity, grouped into runs
    activityRuns: ActivityRun[];
    getActivityBoxLabel: (box: ActivityBox) => string;
    getActivityBoxActivities: (box: ActivityBox) => WindowActivityInPeriod[];
    getActivityPercentage: (count: number, total: number) => string;
    getActivityText: (activity: WindowActivityInPeriod) => string;
    isDayView: boolean;

    // Selection
    showSelection: boolean;
    isSelectionStart: boolean;
    isSelectionIntermediate: boolean;
    isSelectionEnd: boolean;
    selectionTop: number;
    selectionHeight: number;
    selectionEndTop: number;
    selectionEndHeight: number;
    // Pixel range of the current selection in this column; activity under it is highlighted
    selectionRange: { top: number; height: number } | null;
}>();

function runRange(run: ActivityRun): ActivityRunRange {
    return {
        dateStr: props.dayStr,
        start: run.summary.period.start,
        end: run.summary.period.end,
        top: run.top,
        height: run.height,
    };
}

// Rows of activity that fit in a suggestion card under its description and project,
// leaving room for the add/dismiss buttons at the bottom of narrow cards
const MAX_SUGGESTION_ACTIVITIES = 4;

// The card shows as many of these as fit (see .suggestion-activity)
function suggestionCardActivities(sbox: SuggestionBox) {
    // One row per app: the card is too small for window titles (the tooltip has them)
    const byApp = new Map<string, { appName: string; icon?: string | null; share: number }>();
    for (const activity of props.getSuggestionActivity(sbox.suggestion).summary.activities) {
        const app = byApp.get(activity.appName);
        if (app) app.share += activity.share;
        else byApp.set(activity.appName, { ...activity, share: activity.share });
    }
    return [...byApp.values()]
        .sort((a, b) => b.share - a.share)
        .slice(0, MAX_SUGGESTION_ACTIVITIES);
}

function isRunSelected(run: ActivityRun): boolean {
    return (
        !!props.selectionRange &&
        overlaps(props.selectionRange.top, props.selectionRange.height, run)
    );
}

// Selection range drawn in this column, grown to cover the activity it touches
const selectionOutline = computed<{ top: number; height: number } | null>(() => {
    if (!props.showSelection) return null;
    let range: { top: number; height: number } | null = null;
    if (props.isSelectionStart) {
        range = { top: props.selectionTop, height: props.selectionHeight };
    } else if (props.isSelectionIntermediate) {
        range = { top: 0, height: props.totalGridHeight };
    } else if (props.isSelectionEnd) {
        range = { top: props.selectionEndTop, height: props.selectionEndHeight };
    }
    if (!range) return null;
    let top = range.top;
    let bottom = range.top + range.height;
    // Like the selection itself, it doesn't grow past neighbouring entries
    let minTop = -Infinity;
    let maxBottom = Infinity;
    for (const dayEvent of props.dayEvents) {
        const eventBottom = dayEvent.top + dayEvent.height;
        if (eventBottom <= range.top) minTop = Math.max(minTop, eventBottom);
        else if (dayEvent.top >= bottom) maxBottom = Math.min(maxBottom, dayEvent.top);
    }
    for (const run of props.activityRuns) {
        if (run.kind === 'idle' || !overlaps(range.top, range.height, run)) continue;
        top = Math.min(top, Math.max(run.top, minTop));
        bottom = Math.max(bottom, Math.min(run.top + run.height, maxBottom));
    }
    return { top, height: bottom - top };
});

// The gray selection fill, minus the rows of column-wide activity runs
// (those highlight themselves instead)
const selectionFillSegments = computed(() => {
    const outline = selectionOutline.value;
    if (!outline) return [];
    const segments: { top: number; height: number }[] = [];
    let cursor = outline.top;
    const bottom = outline.top + outline.height;
    for (const run of props.activityRuns) {
        if (run.kind !== 'labelled') continue;
        const runBottom = run.top + run.height;
        if (runBottom <= cursor || run.top >= bottom) continue;
        if (run.top > cursor) segments.push({ top: cursor, height: run.top - cursor });
        cursor = Math.max(cursor, runBottom);
    }
    if (cursor < bottom) segments.push({ top: cursor, height: bottom - cursor });
    return segments;
});

// The blue line inside a selection: only alongside activity (not idle time or
// empty slots), joined across activity runs that touch
const selectionLineSegments = computed(() => {
    const outline = selectionOutline.value;
    if (!outline) return [];
    const segments: { top: number; height: number }[] = [];
    for (const run of props.activityRuns) {
        if (run.kind === 'idle' || !overlaps(run.top, run.height, outline)) continue;
        const last = segments[segments.length - 1];
        if (last && run.top <= last.top + last.height + 0.5) {
            last.height = Math.max(last.height, run.top + run.height - last.top);
        } else {
            segments.push({ top: run.top, height: run.height });
        }
    }
    return segments;
});

const emit = defineEmits<{
    (e: 'event-pointerdown', event: PointerEvent, dayEvent: DayEvent): void;
    (e: 'event-keydown-enter', dayEvent: DayEvent): void;
    (
        e: 'resizer-pointerdown',
        event: PointerEvent,
        dayEvent: DayEvent,
        edge: 'start' | 'end',
        dayStr: string
    ): void;
    (e: 'activity-pointerdown', event: PointerEvent, range: ActivityRunRange): void;
    (e: 'accept-suggestion', suggestion: CalendarSuggestion): void;
    (e: 'dismiss-suggestion', suggestion: CalendarSuggestion): void;
    (e: 'open-suggestion', suggestion: CalendarSuggestion): void;
    (e: 'suggestion-contextmenu', suggestion: CalendarSuggestion): void;
    (e: 'activity-contextmenu', box: ActivityBox): void;
}>();
</script>

<template>
    <div
        class="fc-timegrid-col relative border-r border-border bg-transparent pointer-events-none"
        :class="{
            'has-activity-status': hasActivityStatus,
            'activity-expanded': hasActivityStatus && isDayView,
        }"
        :data-date="dayStr"
        :style="{ height: totalGridHeight + 'px' }">
        <div
            class="absolute inset-y-0 left-0.5 right-0.5"
            :class="{
                'fc-events-inset': hasActivityStatus && !isDayView,
                'fc-events-inset-expanded': hasActivityStatus && isDayView,
            }">
            <TooltipProvider
                :disable-hoverable-content="true"
                :delay-duration="300"
                :disabled="showSelection">
                <Tooltip v-for="sbox in suggestionBoxes" :key="'suggestion-' + sbox.suggestion.id">
                    <TooltipTrigger as-child>
                        <div
                            class="fc-suggestion group/suggestion pointer-events-auto absolute inset-x-0 rounded-sm text-xs overflow-hidden cursor-pointer has-[:focus-visible]:ring-1 has-[:focus-visible]:ring-ring"
                            :class="{
                                'fc-suggestion-highlighted':
                                    sbox.suggestion.id === highlightedSuggestionId,
                            }"
                            :style="{
                                top: sbox.top + 'px',
                                height: sbox.height + 'px',
                            }"
                            data-testid="calendar_suggestion"
                            @click="emit('open-suggestion', sbox.suggestion)"
                            @contextmenu="emit('suggestion-contextmenu', sbox.suggestion)">
                            <div
                                class="flex h-full flex-col px-1 py-0.5 focus-visible:outline-none"
                                role="button"
                                tabindex="0"
                                :aria-label="getSuggestionBoxLabel(sbox)"
                                @keydown.enter.prevent="emit('open-suggestion', sbox.suggestion)"
                                @keydown.space.prevent="emit('open-suggestion', sbox.suggestion)">
                                <!-- Laid out like a time entry: description first, project below -->
                                <div class="suggestion-title flex items-center gap-1 min-w-0">
                                    <span class="truncate font-medium text-foreground">
                                        {{ sbox.suggestion.description || 'No description' }}
                                    </span>
                                </div>
                                <div
                                    v-if="sbox.suggestion.projectName && sbox.height >= 32"
                                    class="flex items-center gap-1 min-w-0 text-muted-foreground">
                                    <span
                                        class="w-1.5 h-1.5 rounded-full shrink-0"
                                        :style="{
                                            backgroundColor:
                                                sbox.suggestion.projectColor || '#9ca3af',
                                        }"></span>
                                    <span class="truncate">{{ sbox.suggestion.projectName }}</span>
                                </div>
                                <!-- The apps behind it, small and muted, so it reads as detail. Rows wrap
                                     into a clipped second column, so only whole rows that fit show -->
                                <div
                                    v-if="suggestionCardActivities(sbox).length"
                                    class="suggestion-activity mt-1.5 flex min-h-0 flex-1 flex-col flex-wrap content-start overflow-hidden text-[10px] leading-[13px] text-text-tertiary">
                                    <div
                                        v-for="activity in suggestionCardActivities(sbox)"
                                        :key="activity.appName"
                                        class="flex w-full shrink-0 items-center gap-1">
                                        <img
                                            v-if="activity.icon"
                                            :src="activity.icon"
                                            :alt="activity.appName"
                                            class="h-2.5 w-2.5 shrink-0 rounded-sm opacity-80" />
                                        <!-- Letter tile when there's no icon, like elsewhere -->
                                        <span
                                            v-else
                                            class="flex h-2.5 w-2.5 shrink-0 items-center justify-center rounded-sm bg-white/10 text-[7px] leading-none">
                                            {{ activity.appName.charAt(0).toUpperCase() }}
                                        </span>
                                        <span class="truncate">{{ activity.appName }}</span>
                                        <span class="ml-auto shrink-0 tabular-nums"
                                            >{{ Math.round(activity.share * 100) }}%</span
                                        >
                                    </div>
                                </div>
                            </div>

                            <!-- Top corner when the block is wide enough, else bottom corner when it's tall
                                 enough (see .suggestion-actions); tiny blocks use the context menu instead -->
                            <div
                                class="suggestion-actions absolute right-0.5 items-center gap-0.5 opacity-0 group-hover/suggestion:opacity-100 focus-within:opacity-100">
                                <button
                                    type="button"
                                    class="rounded p-0.5 text-text-secondary hover:bg-black/5 hover:text-foreground dark:hover:bg-white/5"
                                    aria-label="Add suggested time entry"
                                    title="Add"
                                    data-testid="calendar_suggestion_accept"
                                    @click.stop="emit('accept-suggestion', sbox.suggestion)">
                                    <CheckIcon class="h-3.5 w-3.5" />
                                </button>
                                <button
                                    type="button"
                                    class="rounded p-0.5 text-muted-foreground hover:bg-black/5 hover:text-foreground dark:hover:bg-white/5"
                                    aria-label="Dismiss suggestion"
                                    title="Dismiss"
                                    data-testid="calendar_suggestion_dismiss"
                                    @click.stop="emit('dismiss-suggestion', sbox.suggestion)">
                                    <XMarkIcon class="h-3.5 w-3.5" />
                                </button>
                            </div>
                        </div>
                    </TooltipTrigger>
                    <TooltipContent
                        :side="isDayView ? 'right' : 'left'"
                        align="start"
                        :side-offset="8"
                        data-testid="calendar_suggestion_tooltip">
                        <div class="max-w-[300px]">
                            <div class="font-semibold">{{ getSuggestionBoxLabel(sbox) }}</div>
                            <ActivitySummaryList v-bind="getSuggestionActivity(sbox.suggestion)" />
                            <div v-if="sbox.suggestion.hint" class="mt-1.5 opacity-70">
                                {{ sbox.suggestion.hint }}
                            </div>
                        </div>
                    </TooltipContent>
                </Tooltip>
            </TooltipProvider>

            <div
                v-for="dayEvent in dayEvents"
                :key="dayEvent.event.id"
                class="fc-event group pointer-events-auto rounded-sm text-xs cursor-pointer shadow-card border border-border touch-none select-none hover:shadow-dropdown focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
                :class="[
                    getEventOpacityClass(dayEvent, dayStr),
                    {
                        'running-entry rounded-b-none': dayEvent.event.isRunning,
                        'fc-event-break': dayEvent.event.isBreak,
                        'fc-event-dragging': isDragging && dragEventId === dayEvent.event.id,
                        'fc-event-resizing': resizeEventId === dayEvent.event.id,
                        'rounded-t-none': dayEvent.isClippedStart,
                        'rounded-b-none': dayEvent.isClippedEnd,
                        'fc-event-clipped-start': dayEvent.isClippedStart,
                        'fc-event-clipped-end': dayEvent.isClippedEnd,
                    },
                ]"
                :data-event-id="dayEvent.event.id"
                :style="getEventStyle(dayEvent, dayStr)"
                tabindex="0"
                :aria-label="dayEvent.event.title"
                role="button"
                @pointerdown="emit('event-pointerdown', $event, dayEvent)"
                @keydown.enter.prevent="emit('event-keydown-enter', dayEvent)">
                <div
                    v-if="!dayEvent.isClippedStart"
                    class="fc-event-resizer fc-event-resizer-start absolute z-[99] w-full h-3 left-0 top-[-2px] cursor-row-resize flex items-center justify-center opacity-0 group-hover:opacity-100"
                    @pointerdown.stop.prevent="
                        emit('resizer-pointerdown', $event, dayEvent, 'start', dayStr)
                    "></div>
                <div class="px-1 py-0.5 h-full overflow-hidden">
                    <FullCalendarEventContent
                        :title="dayEvent.event.title"
                        :project-name="dayEvent.event.project?.name"
                        :task-name="dayEvent.event.task?.name"
                        :client-name="dayEvent.event.client?.name"
                        :is-break="dayEvent.event.isBreak"
                        :is-misplaced-break="dayEvent.event.isMisplacedBreak"
                        :duration-seconds="getEventDurationSeconds(dayEvent, dayStr)"
                        :start="getEventTimeRange(dayEvent, dayStr).start"
                        :end="getEventTimeRange(dayEvent, dayStr).end"
                        :time-display="eventTimeDisplay" />
                </div>
                <div
                    v-if="!dayEvent.event.isRunning && !dayEvent.isClippedEnd"
                    class="fc-event-resizer fc-event-resizer-end absolute z-[99] w-full h-3 left-0 bottom-[-2px] cursor-row-resize flex items-center justify-center opacity-0 group-hover:opacity-100"
                    @pointerdown.stop.prevent="
                        emit('resizer-pointerdown', $event, dayEvent, 'end', dayStr)
                    "></div>
            </div>
        </div>

        <div
            v-if="showNowIndicator"
            class="fc-timegrid-now-indicator-line absolute left-0 right-0 border-t-2 border-red-500 z-50 pointer-events-none"
            :style="{ top: nowIndicatorTop + 'px' }"></div>

        <!-- One element per run of activity: the hover target, tooltip anchor and click area -->
        <TooltipProvider
            :disable-hoverable-content="true"
            :delay-duration="0"
            :disabled="showSelection">
            <Tooltip v-for="run in activityRuns" :key="'run-' + run.top">
                <TooltipTrigger as-child>
                    <div
                        class="activity-run"
                        :class="{
                            'activity-run-labelled': run.kind === 'labelled',
                            'activity-run-idle': run.kind === 'idle',
                            'activity-run-expanded': isDayView && run.kind === 'labelled',
                            'activity-run-selected': isRunSelected(run),
                        }"
                        :style="{ top: run.top + 'px', height: run.height + 'px' }"
                        @pointerdown.stop="emit('activity-pointerdown', $event, runRange(run))"
                        @contextmenu="emit('activity-contextmenu', run.summary)">
                        <div v-if="run.label" class="activity-status-content">
                            <img
                                v-if="run.label!.icon"
                                :src="run.label!.icon!"
                                :alt="run.label!.appName"
                                class="activity-status-icon" />
                            <div v-else class="activity-status-icon-fallback">
                                {{ run.label!.appName.charAt(0).toUpperCase() }}
                            </div>
                            <span class="activity-status-label">
                                {{ run.label!.label || run.label!.appName }}
                            </span>
                        </div>
                    </div>
                </TooltipTrigger>
                <TooltipContent :side="isDayView ? 'right' : 'left'" align="start" :side-offset="8">
                    <template v-if="getActivityBoxActivities(run.summary).length === 0">
                        {{ getActivityBoxLabel(run.summary) }}
                    </template>
                    <div v-else class="max-w-[300px]">
                        <div class="font-semibold mb-2">
                            {{ getActivityBoxLabel(run.summary) }}
                        </div>
                        <div
                            v-for="(activity, actIdx) in getActivityBoxActivities(
                                run.summary
                            ).slice(0, 5)"
                            :key="actIdx"
                            class="mt-1 text-[11px] opacity-90 flex items-center gap-1.5">
                            <img
                                v-if="activity.icon"
                                :src="activity.icon"
                                :alt="activity.appName"
                                class="w-4 h-4 rounded-sm shrink-0" />
                            <div
                                v-else
                                class="w-4 h-4 rounded-sm bg-white/10 flex items-center justify-center text-[8px] shrink-0">
                                {{ activity.appName.charAt(0).toUpperCase() }}
                            </div>
                            <span class="flex-1 overflow-hidden text-ellipsis whitespace-nowrap">
                                {{
                                    getActivityPercentage(
                                        activity.count,
                                        getActivityBoxActivities(run.summary).reduce(
                                            (sum, a) => sum + a.count,
                                            0
                                        )
                                    )
                                }}%
                                {{ getActivityText(activity) }}
                            </span>
                        </div>
                        <div
                            v-if="getActivityBoxActivities(run.summary).length > 5"
                            class="mt-1 text-[11px] opacity-70 italic">
                            ...and
                            {{ getActivityBoxActivities(run.summary).length - 5 }}
                            more
                        </div>
                    </div>
                </TooltipContent>
            </Tooltip>
        </TooltipProvider>

        <!-- Drag-to-create selection: the faint blue fill skips rows with activity, which
             highlight themselves instead; the outline frames the whole range -->
        <template v-if="selectionOutline">
            <div
                v-for="segment in selectionFillSegments"
                :key="'selection-fill-' + segment.top"
                class="selection-fill absolute pointer-events-none z-[2]"
                :style="{ top: segment.top + 'px', height: segment.height + 'px' }"></div>
            <div
                v-for="segment in selectionLineSegments"
                :key="'selection-line-' + segment.top"
                class="selection-line absolute pointer-events-none z-[11]"
                :style="{ top: segment.top + 'px', height: segment.height + 'px' }"></div>
        </template>

        <div
            v-if="isDragging && dragPreview"
            class="fc-cross-day-preview pointer-events-none mx-px"
            :style="dragPreview"></div>

        <div
            v-if="resizeCrossDayPreview"
            class="fc-cross-day-preview pointer-events-none mx-px"
            :style="resizeCrossDayPreview"></div>
    </div>
</template>

<style scoped>
/* Outline only, so the activity stripe underneath stays the main signal.
   Tailwind opacity modifiers don't work on the plain var() color tokens,
   so the hover fill is done here instead of with bg-card-background/60. */
.fc-suggestion:hover {
    background-color: color-mix(in srgb, var(--theme-color-card-background) 60%, transparent);
}

.fc-event-resizer::after {
    content: '';
    width: 24px;
    height: 3px;
    border-radius: 1.5px;
    background: rgba(255, 255, 255, 0.6);
}
.fc-event-resizer:hover::after {
    background: rgba(255, 255, 255, 0.9);
}

.fc-event-resizing,
.fc-event-resizing .fc-event-resizer {
    cursor: row-resize !important;
}
.fc-event-resizing {
    box-shadow: var(--theme-shadow-dropdown);
}
.fc-event-resizing .fc-event-resizer {
    opacity: 1;
}
.fc-event-resizing .fc-event-resizer::after {
    background: rgba(255, 255, 255, 0.9);
}

.running-entry .fc-event-resizer-end {
    display: none;
}

.fc-timegrid-now-indicator-line::before {
    content: '';
    position: absolute;
    top: -5px;
    left: -4px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background-color: #ef4444;
}

/* One element per run: a rounded line on the left with a gap to the next run.
   Same-app runs with a label also get a faint fill behind the label. Runs
   without a label stay narrow so entries next to them remain clickable.
   The element is square and covers its whole slot, so the pointer is never
   in the gap between runs (rounded corners would leave holes in hit testing);
   the gap and the rounding are only drawn, by the inset line and fill. */
.activity-run {
    --run-gap: 1.5px;
    --run-fill: transparent;
    position: absolute;
    left: 2px;
    width: 8px;
    padding-top: var(--run-gap);
    /* In front of the drag-to-create selection fill (z 2), which skips activity rows */
    z-index: 10;
    cursor: default;
    pointer-events: auto;
}
.activity-run::after {
    content: '';
    position: absolute;
    inset: var(--run-gap) 0;
    /* Behind the line and label, inside the run's own stacking context */
    z-index: -1;
    border-radius: 3px;
    background-color: var(--run-fill);
}
.activity-run::before {
    content: '';
    position: absolute;
    left: 0;
    top: var(--run-gap);
    bottom: var(--run-gap);
    width: 3px;
    border-radius: 9999px;
    background-color: rgba(14, 165, 233, 0.55);
}
.activity-run:hover::before {
    background-color: rgb(14, 165, 233);
}
/* Inside a selection one connected line replaces the runs' own lines */
.activity-run-selected::before {
    opacity: 0;
}
.activity-run-labelled {
    width: calc(100% - 6px);
    --run-fill: rgba(14, 165, 233, 0.05);
}
.activity-run-labelled:hover {
    --run-fill: rgba(14, 165, 233, 0.1);
}
/* Selected (dragged over or clicked): the same faint blue as the rest of the
   selection, filling the gaps so the selection reads as one area */
.activity-run-labelled.activity-run-selected::after {
    inset: 0;
    border-radius: 0;
}
.activity-run-expanded {
    width: 198px;
}
.activity-run-idle::before {
    background-color: rgba(156, 163, 175, 0.3);
}
.activity-run-idle:hover::before {
    background-color: rgba(156, 163, 175, 0.7);
}

/* Lined up with the activity runs */
.selection-fill {
    left: 2px;
    right: 4px;
    border-radius: 4px;
    background-color: rgba(14, 165, 233, 0.15);
}

/* Replaces the selected runs' own lines with one connected line per stretch of activity */
.selection-line {
    left: 2px;
    width: 3px;
    border-radius: 9999px;
    background-color: rgb(14, 165, 233);
}
.activity-run-labelled.activity-run-selected {
    --run-fill: rgba(14, 165, 233, 0.15);
}

/* Selected from outside the calendar: the dashed outline turns solid */
.fc-suggestion.fc-suggestion-highlighted {
    border-style: solid;
    border-color: color-mix(
        in srgb,
        var(--color-text-tertiary) 45%,
        var(--theme-color-input-border)
    );
}
/* Opaque, so grid lines and activity behind a suggestion don't show through */
.fc-suggestion {
    background-color: var(--theme-color-card-background);
    border: 1px dashed var(--theme-color-input-border);
    /* Its size is set inline, so the add/dismiss buttons can query it */
    container-type: size;
}
.suggestion-actions {
    display: none;
}
@container (min-height: 44px) {
    .suggestion-actions {
        display: flex;
        bottom: 2px;
    }
    /* Keep the activity rows clear of the buttons in the bottom corner */
    .suggestion-activity {
        margin-bottom: 18px;
    }
}
/* Wide enough to keep the buttons beside the title */
@container (min-width: 140px) {
    .suggestion-actions {
        display: flex;
        top: 2px;
        bottom: auto;
    }
    .suggestion-activity {
        margin-bottom: 0;
    }
    /* Room for the buttons only while they show, so the title isn't cut short otherwise */
    .fc-suggestion:hover .suggestion-title,
    .fc-suggestion:focus-within .suggestion-title {
        padding-right: 2.75rem;
    }
}
:global(.dark) .fc-suggestion:hover {
    background-color: color-mix(in srgb, white 8%, var(--theme-color-card-background));
}

.activity-status-content {
    position: relative;
    z-index: 1;
    display: flex;
    align-items: center;
    gap: 4px;
    /* Pinned to the top of the run, as tall as one slot */
    padding: 0 4px 0 11px;
    height: 24px;
    max-height: 100%;
    overflow: hidden;
}

.activity-status-icon {
    width: 14px;
    height: 14px;
    border-radius: 2px;
    flex-shrink: 0;
}

.activity-status-icon-fallback {
    width: 14px;
    height: 14px;
    border-radius: 2px;
    background-color: rgba(14, 165, 233, 0.2);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 8px;
    flex-shrink: 0;
    color: rgba(14, 165, 233, 0.8);
}

.activity-status-label {
    font-size: 10px;
    line-height: 1.2;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    opacity: 0.8;
}

.fc-events-inset {
    left: 8px;
}

.fc-events-inset-expanded {
    left: 204px;
}

/* Breaks get a hatched texture so they can not be confused with a project color */
.fc-event-break {
    background-image: repeating-linear-gradient(
        -45deg,
        transparent,
        transparent 5px,
        rgba(217, 119, 6, 0.15) 5px,
        rgba(217, 119, 6, 0.15) 7px
    );
}
</style>
