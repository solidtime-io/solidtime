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
import TimeEntrySuggestionRow from '@/packages/ui/src/TimeEntry/TimeEntrySuggestionRow.vue';
import TimeEntryCreateModal from '@/packages/ui/src/TimeEntry/TimeEntryCreateModal.vue';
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
        // Suggested entries, shown at the top of their day (emits accept/dismiss-suggestion)
        suggestions?: CalendarSuggestion[];
    }>(),
    {
        groupSimilarTimeEntries: true,
    }
);

const emit = defineEmits<{
    (e: 'accept-suggestion', suggestion: CalendarSuggestion): void;
    (e: 'dismiss-suggestion', suggestion: CalendarSuggestion): void;
}>();

const suggestionsByDay = computed(() => groupSuggestionsByDay(props.suggestions));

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

// Opening a suggestion edits it in the create modal before adding it, like in the calendar
const showSuggestionModal = ref(false);
const openedSuggestion = ref<CalendarSuggestion | null>(null);
const suggestionDefaults = computed(() =>
    openedSuggestion.value
        ? {
              description: openedSuggestion.value.description,
              project_id: openedSuggestion.value.projectId ?? null,
              task_id: openedSuggestion.value.taskId ?? null,
              billable: openedSuggestion.value.billable,
          }
        : null
);

function openSuggestion(suggestion: CalendarSuggestion) {
    openedSuggestion.value = suggestion;
    showSuggestionModal.value = true;
}

async function createFromSuggestion(entry: Omit<CreateTimeEntryBody, 'member_id'>) {
    await props.createTimeEntry(entry);
}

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
            <TimeEntrySuggestionRow
                v-for="suggestion in daySuggestions"
                :key="'suggestion-' + suggestion.id"
                :suggestion="suggestion"
                @accept="emit('accept-suggestion', $event)"
                @dismiss="emit('dismiss-suggestion', $event)"
                @open="openSuggestion"></TimeEntrySuggestionRow>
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
        <!-- Always mounted: the modal applies start/end when they change -->
        <TimeEntryCreateModal
            v-if="suggestions"
            v-model:show="showSuggestionModal"
            :start="openedSuggestion?.start"
            :end="openedSuggestion?.end"
            :defaults="suggestionDefaults"
            :create-time-entry="createFromSuggestion"
            :create-project
            :create-client
            :create-tag
            :can-create-project
            :enable-estimated-time
            :projects
            :tasks
            :tags
            :clients
            :currency
            :organization-billable-rate="organizationBillableRate"></TimeEntryCreateModal>
    </div>
</template>

<style scoped></style>
