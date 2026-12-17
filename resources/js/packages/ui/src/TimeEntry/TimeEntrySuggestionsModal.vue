<script setup lang="ts">
import { computed, inject, nextTick, ref, watch, type ComputedRef } from 'vue';
import { CheckIcon, XMarkIcon } from '@heroicons/vue/20/solid';
import type {
    Client,
    CreateClientBody,
    CreateProjectBody,
    Organization,
    Project,
    Tag,
    Task,
} from '@/packages/api/src';
import DialogModal from '@/packages/ui/src/DialogModal.vue';
import PrimaryButton from '@/packages/ui/src/Buttons/PrimaryButton.vue';
import SecondaryButton from '@/packages/ui/src/Buttons/SecondaryButton.vue';
import TimeTrackerProjectTaskDropdown from '@/packages/ui/src/TimeTracker/TimeTrackerProjectTaskDropdown.vue';
import TimeEntryRowTagDropdown from '@/packages/ui/src/TimeEntry/TimeEntryRowTagDropdown.vue';
import BillableToggleButton from '@/packages/ui/src/Input/BillableToggleButton.vue';
import type { CalendarSuggestion } from '@/packages/ui/src/FullCalendar/suggestionTypes';
import {
    formatDate,
    formatHumanReadableDuration,
    formatStartEnd,
    formatWeekday,
    getLocalizedDayJs,
} from '@/packages/ui/src/utils/time';

// A day's suggestions next to the day in the calendar (the calendar slot, which gets
// the suggestions with their edits). Description, project, tags and billable are
// edited in place; adding sends the edited suggestion.
const props = defineProps<{
    date: string;
    suggestions: CalendarSuggestion[];
    projects: Project[];
    tasks: Task[];
    clients: Client[];
    tags: Tag[];
    createTag: (name: string) => Promise<Tag | undefined>;
    createProject: (project: CreateProjectBody) => Promise<Project | undefined>;
    createClient: (client: CreateClientBody) => Promise<Client | undefined>;
    currency: string;
    enableEstimatedTime: boolean;
    organizationBillableRate: number | null;
    canCreateProject: boolean;
}>();

const show = defineModel<boolean>('show', { default: false });

const emit = defineEmits<{
    accept: [suggestion: CalendarSuggestion];
    dismiss: [suggestion: CalendarSuggestion];
}>();

const organization = inject<ComputedRef<Organization>>('organization');

function seconds(item: { start: string; end: string }) {
    return getLocalizedDayJs(item.end).diff(getLocalizedDayJs(item.start), 'second');
}
function formatSeconds(value: number) {
    return formatHumanReadableDuration(
        value,
        organization?.value?.interval_format,
        organization?.value?.number_format
    );
}
function timeRange(item: { start: string; end: string }) {
    return formatStartEnd(item.start, item.end, organization?.value?.time_format);
}
const title = computed(
    () => `${formatWeekday(props.date)} ${formatDate(props.date, organization?.value?.date_format)}`
);

// Edits per suggestion, kept until it's added or dismissed
type SuggestionEdit = Partial<
    Pick<CalendarSuggestion, 'description' | 'projectId' | 'taskId' | 'billable' | 'tags'>
>;
const edits = ref<Record<string, SuggestionEdit>>({});
function applyEdit(suggestion: CalendarSuggestion, edit: SuggestionEdit) {
    edits.value = { ...edits.value, [suggestion.id]: { ...edits.value[suggestion.id], ...edit } };
}
function withEdits(suggestion: CalendarSuggestion): CalendarSuggestion {
    const edit = edits.value[suggestion.id];
    if (!edit) return suggestion;
    const merged = { ...suggestion, ...edit };
    if ('projectId' in edit) {
        const project = props.projects.find((candidate) => candidate.id === edit.projectId);
        merged.projectName = project?.name ?? null;
        merged.projectColor = project?.color ?? null;
    }
    return merged;
}

// In the calendar's order, with their edits
const edited = computed(() =>
    props.suggestions.map(withEdits).sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
);
const totalDuration = computed(() =>
    formatSeconds(props.suggestions.reduce((sum, s) => sum + seconds(s), 0))
);

function updateDescription(suggestion: CalendarSuggestion, event: Event) {
    const value = (event.target as HTMLInputElement).value.trim();
    if (value !== (suggestion.description ?? '')) applyEdit(suggestion, { description: value });
}
// Like a time entry row: picking a project takes over its billable default
function updateProject(
    suggestion: CalendarSuggestion,
    projectId: string | null,
    taskId: string | null
) {
    const project = props.projects.find((candidate) => candidate.id === projectId);
    applyEdit(suggestion, {
        projectId,
        taskId,
        billable: project ? project.is_billable : suggestion.billable,
    });
}

// Close once everything has been added or dismissed
watch(
    () => props.suggestions.length,
    (count) => {
        if (count === 0) show.value = false;
    }
);
watch(show, (open) => {
    if (open) edits.value = {};
});

// The selected card; clicking or focusing into one selects it. Its buttons work either way.
const selectedId = ref<string | null>(null);
watch(
    show,
    (open) => {
        if (open) selectedId.value = edited.value[0]?.id ?? null;
    },
    { immediate: true }
);
// After adding or dismissing the selected suggestion, the next one is selected
function act(action: 'accept' | 'dismiss', suggestion: CalendarSuggestion) {
    if (suggestion.id === selectedId.value) {
        const index = edited.value.findIndex((s) => s.id === suggestion.id);
        selectedId.value = (edited.value[index + 1] ?? edited.value[index - 1])?.id ?? null;
    }
    if (action === 'accept') emit('accept', suggestion);
    else emit('dismiss', suggestion);
}

// A suggestion can also go away without the list's buttons, e.g. through the calendar's;
// the next one in time is selected then
watch(edited, (current, previous) => {
    if (!selectedId.value || current.some((s) => s.id === selectedId.value)) return;
    const start = previous?.find((s) => s.id === selectedId.value)?.start;
    const next = start ? current.find((s) => s.start >= start) : undefined;
    selectedId.value = (next ?? current[current.length - 1])?.id ?? null;
});

function addAll() {
    for (const suggestion of [...edited.value]) emit('accept', suggestion);
}

// Shows the selected card in the list, e.g. after it was picked in the calendar
const listRef = ref<HTMLElement | null>(null);
watch(selectedId, async (id) => {
    if (!id) return;
    await nextTick();
    listRef.value
        ?.querySelector(`[data-suggestion-id="${CSS.escape(id)}"]`)
        ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
});
function selectById(id: string) {
    selectedId.value = id;
}

function showsControls(suggestion: CalendarSuggestion) {
    return suggestion.id === selectedId.value;
}
</script>

<template>
    <DialogModal closeable :show="show" max-width="4xl" @close="show = false">
        <template #title>
            <span data-testid="suggestions_modal_title">
                {{ title }}
                <span class="font-normal text-text-tertiary">
                    · {{ suggestions.length }} suggested
                    {{ suggestions.length === 1 ? 'entry' : 'entries' }}
                </span>
            </span>
        </template>
        <template #content>
            <div class="grid h-[520px] grid-cols-[minmax(0,1fr)_360px] gap-4">
                <ul ref="listRef" class="-m-1 min-h-0 min-w-0 space-y-1.5 overflow-y-auto p-1">
                    <li
                        v-for="suggestion in edited"
                        :key="suggestion.id"
                        tabindex="0"
                        class="group cursor-pointer rounded-lg border px-3 py-2 transition-colors focus:outline-none"
                        :class="
                            suggestion.id === selectedId
                                ? 'border-input-border bg-card-background shadow-md'
                                : 'border-card-border hover:border-input-border'
                        "
                        :data-suggestion-id="suggestion.id"
                        data-testid="suggestions_modal_item"
                        @click="selectedId = suggestion.id"
                        @focusin="selectedId = suggestion.id">
                        <div v-if="!showsControls(suggestion)" class="flex items-center gap-3">
                            <span
                                class="min-w-0 flex-1 truncate py-0.5 text-sm"
                                :class="
                                    suggestion.description
                                        ? 'text-text-primary'
                                        : 'text-text-tertiary'
                                "
                                data-testid="suggestions_modal_description_text">
                                {{ suggestion.description || 'No description' }}
                            </span>
                            <span
                                v-if="suggestion.projectName"
                                class="flex min-w-0 shrink items-center gap-1.5 truncate text-sm text-text-secondary">
                                <span
                                    class="h-2 w-2 shrink-0 rounded-full"
                                    :style="{
                                        backgroundColor:
                                            suggestion.projectColor || 'var(--color-text-tertiary)',
                                    }"></span>
                                <span class="truncate">{{ suggestion.projectName }}</span>
                            </span>
                            <span class="shrink-0 text-sm text-text-tertiary">
                                {{ timeRange(suggestion) }}
                                <span class="ml-1.5 font-medium text-text-primary">{{
                                    formatSeconds(seconds(suggestion))
                                }}</span>
                            </span>
                        </div>
                        <div v-else class="space-y-1">
                            <div class="flex items-center gap-3">
                                <input
                                    :value="suggestion.description ?? ''"
                                    placeholder="Add a description"
                                    aria-label="Description"
                                    class="-mx-1.5 min-w-0 flex-1 rounded-md border-0 bg-transparent px-1.5 py-0.5 text-base font-medium text-text-primary placeholder:text-text-tertiary hover:bg-tertiary focus:bg-tertiary focus:ring-0"
                                    data-testid="suggestions_modal_description"
                                    @blur="updateDescription(suggestion, $event)"
                                    @keydown.enter="($event.target as HTMLInputElement).blur()" />
                                <span
                                    class="shrink-0 whitespace-nowrap text-sm font-medium text-text-primary">
                                    {{ formatSeconds(seconds(suggestion)) }}
                                </span>
                            </div>
                            <div class="text-sm text-text-tertiary">
                                {{ timeRange(suggestion) }}
                            </div>
                            <div class="-ml-2 flex min-w-0 items-center gap-1">
                                <TimeTrackerProjectTaskDropdown
                                    class="min-w-0"
                                    :project="suggestion.projectId ?? null"
                                    :task="suggestion.taskId ?? null"
                                    :clients
                                    :create-project
                                    :create-client
                                    :can-create-project
                                    :currency
                                    :organization-billable-rate="organizationBillableRate"
                                    :projects
                                    :tasks
                                    :enable-estimated-time
                                    align="start"
                                    @changed="
                                        (projectId: string | null, taskId: string | null) =>
                                            updateProject(suggestion, projectId, taskId)
                                    " />

                                <TimeEntryRowTagDropdown
                                    :tags
                                    :create-tag
                                    :model-value="suggestion.tags ?? []"
                                    @changed="
                                        (tags: string[]) => applyEdit(suggestion, { tags })
                                    " />
                                <BillableToggleButton
                                    :model-value="!!suggestion.billable"
                                    size="small"
                                    faded
                                    @changed="
                                        (billable: boolean) => applyEdit(suggestion, { billable })
                                    " />
                            </div>
                            <div class="grid grid-cols-2 gap-2 pt-2">
                                <SecondaryButton
                                    type="button"
                                    size="small"
                                    :icon="XMarkIcon"
                                    class="justify-center"
                                    data-testid="suggestions_modal_dismiss"
                                    @click.stop="act('dismiss', suggestion)">
                                    Dismiss
                                </SecondaryButton>
                                <SecondaryButton
                                    type="button"
                                    size="small"
                                    :icon="CheckIcon"
                                    class="justify-center"
                                    data-testid="suggestions_modal_accept"
                                    @click.stop="act('accept', suggestion)">
                                    Add
                                </SecondaryButton>
                            </div>
                        </div>
                    </li>
                </ul>

                <!-- The day in the calendar, with entries, suggestions and activity -->
                <div
                    class="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border border-card-border"
                    data-testid="suggestions_modal_calendar">
                    <slot
                        name="calendar"
                        :suggestions="edited"
                        :selected-id="selectedId"
                        :select="selectById"></slot>
                </div>
            </div>
        </template>
        <template #footer>
            <div class="flex w-full items-center justify-between gap-2">
                <span class="text-sm text-text-tertiary">{{ totalDuration }} suggested</span>
                <div class="flex gap-2">
                    <SecondaryButton type="button" @click="show = false">Close</SecondaryButton>
                    <PrimaryButton
                        type="button"
                        data-testid="suggestions_modal_add_all"
                        @click="addAll">
                        Add all
                    </PrimaryButton>
                </div>
            </div>
        </template>
    </DialogModal>
</template>
