<script setup lang="ts">
import { computed, ref } from 'vue';
import type {
    CreateClientBody,
    CreateProjectBody,
    CreateTimeEntryBody,
    Project,
    Tag,
    Task,
    TimeEntry,
    Client,
} from '@/packages/api/src';
import { getDayJsInstance, getLocalizedDateFromTimestamp } from '@/packages/ui/src/utils/time';
import {
    getBreakPlacementHint,
    type BreakPlacementHint,
} from '@/packages/ui/src/utils/breakPlacement';
import TimeEntryAggregateRow from '@/packages/ui/src/TimeEntry/TimeEntryAggregateRow.vue';
import TimeEntryRowHeading from '@/packages/ui/src/TimeEntry/TimeEntryRowHeading.vue';
import TimeEntryRow from '@/packages/ui/src/TimeEntry/TimeEntryRow.vue';
import type { TimeEntriesGroupedByType } from '@/types/time-entries';
import TimeEntrySuggestionsDayRow from '@/packages/ui/src/TimeEntry/TimeEntrySuggestionsDayRow.vue';
import TimeEntryCalendar from '@/packages/ui/src/FullCalendar/TimeEntryCalendar.vue';
import type { ActivityPeriod } from '@/packages/ui/src/FullCalendar/activityTypes';
import type { Dayjs } from 'dayjs';
import TimeEntrySuggestionsModal from '@/packages/ui/src/TimeEntry/TimeEntrySuggestionsModal.vue';
import type { CalendarSuggestion } from '@/packages/ui/src/FullCalendar/suggestionTypes';
import { groupSuggestionsByDay, mergeDays } from '@/packages/ui/src/TimeEntry/suggestionsByDay';

const selectedTimeEntries = defineModel<TimeEntry[]>('selected', {
    default: () => [],
});

const props = withDefaults(
    defineProps<{
        timeEntries: TimeEntry[];
        projects: Project[];
        tasks: Task[];
        tags: Tag[];
        clients: Client[];
        createTag: (name: string) => Promise<Tag | undefined>;
        updateTimeEntry: (entry: TimeEntry) => void;
        updateTimeEntries: (ids: string[], changes: Partial<TimeEntry>) => void;
        deleteTimeEntries: (entries: TimeEntry[]) => void;
        createTimeEntry: (entry: Omit<CreateTimeEntryBody, 'member_id'>) => void;
        createProject: (project: CreateProjectBody) => Promise<Project | undefined>;
        createClient: (client: CreateClientBody) => Promise<Client | undefined>;
        currency: string;
        organizationBillableRate: number | null;
        enableEstimatedTime: boolean;
        canCreateProject: boolean;
        groupSimilarTimeEntries?: boolean;
        // Host-provided navigation to the calendar for a break's day (YYYY-MM-DD)
        fixInCalendar?: (date: string) => void;
        // Suggested entries, opened from a row at the top of their day (emits accept/dismiss-suggestion)
        suggestions?: CalendarSuggestion[];
        // Recorded activity for the calendar in the suggestions modal; the host loads it
        // for the range the calendar reports through suggestion-dates-change
        suggestionActivityPeriods?: ActivityPeriod[];
    }>(),
    {
        groupSimilarTimeEntries: true,
    }
);

const emit = defineEmits<{
    (e: 'accept-suggestion', suggestion: CalendarSuggestion): void;
    (e: 'dismiss-suggestion', suggestion: CalendarSuggestion): void;
    (
        e: 'suggestion-dates-change',
        payload: { start: Dayjs; end: Dayjs; slotMinutes: number }
    ): void;
}>();

const suggestionsByDay = computed(() => groupSuggestionsByDay(props.suggestions));

// The day whose suggestions are open in the modal
const suggestionsModalDay = ref<string | null>(null);
const showSuggestionsModal = ref(false);
function openSuggestionsModal(day: string) {
    suggestionsModalDay.value = day;
    showSuggestionsModal.value = true;
}
// The modal's calendar opens at the day's first suggestion
function firstSuggestionStart(day: string) {
    const starts = (suggestionsByDay.value[day] ?? []).map((s) => s.start).sort();
    return starts[0] ?? null;
}

// The calendar in the modal works on whole entries; these adapt the table's callbacks
async function calendarCreateTimeEntry(
    entry: Omit<TimeEntry, 'id' | 'organization_id' | 'user_id'>
) {
    await props.createTimeEntry(entry as unknown as Omit<CreateTimeEntryBody, 'member_id'>);
}
async function calendarUpdateTimeEntry(entry: TimeEntry) {
    await props.updateTimeEntry(entry);
}
async function calendarDeleteTimeEntry(timeEntryId: string) {
    const entry = props.timeEntries.find((candidate) => candidate.id === timeEntryId);
    if (entry) await props.deleteTimeEntries([entry]);
}

const NO_ENTRIES: TimeEntriesGroupedByType[] = [];
const NO_SUGGESTIONS: CalendarSuggestion[] = [];

// Days with entries or suggestions, latest first, so days with only suggestions show too
const dayGroups = computed(() =>
    mergeDays(Object.keys(groupedTimeEntries.value), Object.keys(suggestionsByDay.value)).map(
        (day) => ({
            day,
            value: groupedTimeEntries.value[day] ?? NO_ENTRIES,
            daySuggestions: suggestionsByDay.value[day] ?? NO_SUGGESTIONS,
        })
    )
);

const breakPlacementHints = computed<Record<string, BreakPlacementHint | null>>(() => {
    const hints: Record<string, BreakPlacementHint | null> = {};
    for (const entry of props.timeEntries) {
        if (entry.type === 'break') {
            hints[entry.id] = getBreakPlacementHint(entry, props.timeEntries);
        }
    }
    return hints;
});

const groupedTimeEntries = computed(() => {
    const groupedEntriesByDay: Record<string, TimeEntry[]> = {};
    for (const entry of props.timeEntries) {
        // skip current time entry
        if (entry.end === null) {
            continue;
        }
        const oldEntries = groupedEntriesByDay[getLocalizedDateFromTimestamp(entry.start)];
        groupedEntriesByDay[getLocalizedDateFromTimestamp(entry.start)] = [
            ...(oldEntries ?? []),
            entry,
        ];
    }
    const groupedEntriesByDayAndType: Record<string, TimeEntriesGroupedByType[]> = {};
    for (const dailyEntriesKey in groupedEntriesByDay) {
        const dailyEntries = groupedEntriesByDay[dailyEntriesKey]!;
        const newDailyEntries: TimeEntriesGroupedByType[] = [];

        for (const entry of dailyEntries) {
            if (!props.groupSimilarTimeEntries) {
                newDailyEntries.push({ ...entry, timeEntries: [entry] });
                continue;
            }

            // check if same entry already exists
            const oldEntriesIndex = newDailyEntries.findIndex(
                (e) =>
                    e.project_id === entry.project_id &&
                    e.task_id === entry.task_id &&
                    e.billable === entry.billable &&
                    e.type === entry.type &&
                    e.description === entry.description
            );
            if (oldEntriesIndex !== -1 && newDailyEntries[oldEntriesIndex]) {
                const existingEntry = newDailyEntries[oldEntriesIndex]!;
                existingEntry.timeEntries.push(entry);

                // Add up durations for time entries of the same type
                existingEntry.duration = (existingEntry.duration ?? 0) + (entry?.duration ?? 0);

                // adapt start end times so they show the earliest start and latest end time
                if (
                    getDayJsInstance()(entry.start).isBefore(
                        getDayJsInstance()(existingEntry.start)
                    )
                ) {
                    existingEntry.start = entry.start;
                }
                if (getDayJsInstance()(entry.end).isAfter(getDayJsInstance()(existingEntry.end))) {
                    existingEntry.end = entry.end;
                }
            } else {
                newDailyEntries.push({ ...entry, timeEntries: [entry] });
            }
        }

        groupedEntriesByDayAndType[dailyEntriesKey] = newDailyEntries;
    }

    return groupedEntriesByDayAndType;
});

function startTimeEntryFromExisting(entry: TimeEntry) {
    props.createTimeEntry({
        project_id: entry.project_id,
        task_id: entry.task_id,
        start: getDayJsInstance().utc().format(),
        end: null,
        billable: entry.billable,
        type: entry.type,
        description: entry.description,
        tags: [...entry.tags],
    });
}

function sumDuration(timeEntries: TimeEntry[]) {
    // Breaks are not working time: the day total only sums work entries,
    // the break portion is shown separately in the heading
    return timeEntries
        .filter((entry) => entry.type !== 'break')
        .reduce((acc, entry) => acc + (entry?.duration ?? 0), 0);
}

function sumBreakDuration(timeEntries: TimeEntry[]) {
    return timeEntries
        .filter((entry) => entry.type === 'break')
        .reduce((acc, entry) => acc + (entry?.duration ?? 0), 0);
}
function selectAllTimeEntries(value: TimeEntriesGroupedByType[]) {
    for (const timeEntry of value) {
        if ('timeEntries' in timeEntry) {
            for (const subTimeEntry of timeEntry.timeEntries) {
                selectedTimeEntries.value.push(subTimeEntry);
            }
        } else {
            selectedTimeEntries.value.push(timeEntry);
        }
    }
}
function unselectAllTimeEntries(value: TimeEntriesGroupedByType[]) {
    selectedTimeEntries.value = selectedTimeEntries.value.filter((timeEntry) => {
        return !value.find(
            (filterTimeEntry) =>
                filterTimeEntry.id === timeEntry.id ||
                filterTimeEntry.timeEntries?.find(
                    (subTimeEntry) => subTimeEntry.id === timeEntry.id
                )
        );
    });
}
</script>

<template>
    <div class="@container">
        <div v-for="{ day, value, daySuggestions } in dayGroups" :key="day">
            <TimeEntryRowHeading
                :date="day"
                :duration="sumDuration(value)"
                :break-duration="sumBreakDuration(value)"
                :checked="
                    value.length > 0 &&
                    value.every((timeEntry: TimeEntry) => selectedTimeEntries.includes(timeEntry))
                "
                @select-all="selectAllTimeEntries(value)"
                @unselect-all="unselectAllTimeEntries(value)"></TimeEntryRowHeading>
            <TimeEntrySuggestionsDayRow
                v-if="daySuggestions.length > 0"
                :suggestions="daySuggestions"
                @open="openSuggestionsModal(day)"></TimeEntrySuggestionsDayRow>
            <template v-for="entry in value" :key="entry.id">
                <TimeEntryAggregateRow
                    v-if="'timeEntries' in entry && entry.timeEntries.length > 1"
                    :create-project
                    :can-create-project
                    :enable-estimated-time
                    :selected-time-entries="selectedTimeEntries"
                    :create-client
                    :projects="projects"
                    :tasks="tasks"
                    :tags="tags"
                    :clients
                    :on-start-stop-click="startTimeEntryFromExisting"
                    :duplicate-time-entry="createTimeEntry"
                    :update-time-entries
                    :update-time-entry
                    :delete-time-entries
                    :create-tag
                    :currency="currency"
                    :organization-billable-rate="organizationBillableRate"
                    :break-placement-hints="breakPlacementHints"
                    :fix-in-calendar="fixInCalendar"
                    :time-entry="entry"
                    @selected="
                        (timeEntries: TimeEntry[]) => {
                            selectedTimeEntries = [...selectedTimeEntries, ...timeEntries];
                        }
                    "
                    @unselected="
                        (timeEntriesToUnselect: TimeEntry[]) => {
                            selectedTimeEntries = selectedTimeEntries.filter(
                                (item: TimeEntry) =>
                                    !timeEntriesToUnselect.find(
                                        (filterEntry: TimeEntry) => filterEntry.id === item.id
                                    )
                            );
                        }
                    "></TimeEntryAggregateRow>
                <TimeEntryRow
                    v-else
                    :create-client
                    :enable-estimated-time
                    :can-create-project
                    :create-project
                    :projects="projects"
                    :selected="
                        !!selectedTimeEntries.find(
                            (filterEntry: TimeEntry) => filterEntry.id === entry.id
                        )
                    "
                    :tasks="tasks"
                    :tags="tags"
                    :clients
                    :create-tag
                    :organization-billable-rate="organizationBillableRate"
                    :update-time-entry
                    :on-start-stop-click="() => startTimeEntryFromExisting(entry)"
                    :delete-time-entry="() => deleteTimeEntries([entry])"
                    :duplicate-time-entry="() => createTimeEntry(entry)"
                    :create-time-entry="createTimeEntry"
                    :placement-hint="breakPlacementHints[entry.timeEntries[0]!.id] ?? null"
                    :fix-in-calendar="fixInCalendar"
                    :currency="currency"
                    :time-entry="entry.timeEntries[0]!"
                    @selected="selectedTimeEntries.push(entry)"
                    @unselected="
                        selectedTimeEntries = selectedTimeEntries.filter(
                            (item: TimeEntry) => item.id !== entry.id
                        )
                    "></TimeEntryRow>
            </template>
        </div>
        <TimeEntrySuggestionsModal
            v-if="suggestionsModalDay"
            v-model:show="showSuggestionsModal"
            :date="suggestionsModalDay"
            :suggestions="suggestionsByDay[suggestionsModalDay] ?? NO_SUGGESTIONS"
            :projects
            :tasks
            :clients
            :tags
            :create-tag
            :create-project
            :create-client
            :currency
            :enable-estimated-time
            :organization-billable-rate="organizationBillableRate"
            :can-create-project
            @accept="emit('accept-suggestion', $event)"
            @dismiss="emit('dismiss-suggestion', $event)">
            <template #calendar="{ suggestions: daySuggestions, selectedId, select }">
                <TimeEntryCalendar
                    :key="suggestionsModalDay"
                    initial-view="timeGridDay"
                    hide-toolbar
                    hide-day-header
                    compact-activity
                    selectable-suggestions
                    :highlighted-suggestion-id="selectedId"
                    :initial-date="suggestionsModalDay"
                    :initial-scroll-time="firstSuggestionStart(suggestionsModalDay)"
                    :time-entries="timeEntries"
                    :suggestions="daySuggestions"
                    :activity-periods="suggestionActivityPeriods"
                    :projects
                    :tasks
                    :clients
                    :tags
                    :enable-estimated-time
                    :currency
                    :can-create-project
                    :organization-billable-rate="organizationBillableRate"
                    :create-time-entry="calendarCreateTimeEntry"
                    :update-time-entry="calendarUpdateTimeEntry"
                    :delete-time-entry="calendarDeleteTimeEntry"
                    :create-project
                    :create-client
                    :create-tag
                    @dates-change="emit('suggestion-dates-change', $event)"
                    @accept-suggestion="emit('accept-suggestion', $event)"
                    @dismiss-suggestion="emit('dismiss-suggestion', $event)"
                    @select-suggestion="select($event.id)"></TimeEntryCalendar>
            </template>
        </TimeEntrySuggestionsModal>
    </div>
</template>

<style scoped></style>
