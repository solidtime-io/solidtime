<script setup lang="ts">
import { computed, inject, type ComputedRef } from 'vue';
import { CheckIcon, PencilIcon, SparklesIcon, XMarkIcon } from '@heroicons/vue/20/solid';
import type { Organization } from '@/packages/api/src';
import MainContainer from '@/packages/ui/src/MainContainer.vue';
import type { CalendarSuggestion } from '@/packages/ui/src/FullCalendar/suggestionTypes';
import {
    formatHumanReadableDuration,
    formatStartEnd,
    getLocalizedDayJs,
} from '@/packages/ui/src/utils/time';
import {
    ContextMenu,
    ContextMenuContent,
    ContextMenuItem,
    ContextMenuSeparator,
    ContextMenuTrigger,
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from '@/packages/ui/src';

const props = defineProps<{
    suggestion: CalendarSuggestion;
}>();

const emit = defineEmits<{
    accept: [suggestion: CalendarSuggestion];
    dismiss: [suggestion: CalendarSuggestion];
    open: [suggestion: CalendarSuggestion];
}>();

const organization = inject<ComputedRef<Organization>>('organization');

const timeRange = computed(() =>
    formatStartEnd(props.suggestion.start, props.suggestion.end, organization?.value?.time_format)
);

const duration = computed(() =>
    formatHumanReadableDuration(
        getLocalizedDayJs(props.suggestion.end).diff(
            getLocalizedDayJs(props.suggestion.start),
            'second'
        ),
        organization?.value?.interval_format,
        organization?.value?.number_format
    )
);

const label = computed(() => {
    const title = [props.suggestion.description, props.suggestion.projectName]
        .filter(Boolean)
        .join(' · ');
    return title
        ? `Suggested: ${title} (${timeRange.value})`
        : `Suggested time entry (${timeRange.value})`;
});
</script>

<template>
    <ContextMenu>
        <ContextMenuTrigger as-child>
            <div
                class="border-b border-default-background-separator min-w-0 bg-row-background"
                data-testid="time_entry_suggestion">
                <MainContainer class="min-w-0">
                    <TooltipProvider :delay-duration="300" :disable-hoverable-content="true">
                        <Tooltip :disabled="!suggestion.hint">
                            <TooltipTrigger as-child>
                                <div
                                    class="suggestion-row group my-1 flex min-w-0 cursor-pointer items-center justify-between gap-2 rounded-lg py-1 pl-1.5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
                                    @click="emit('open', suggestion)">
                                    <div
                                        class="flex min-w-0 flex-1 items-center gap-2 focus-visible:outline-none"
                                        role="button"
                                        tabindex="0"
                                        :aria-label="label"
                                        @keydown.enter.prevent="emit('open', suggestion)"
                                        @keydown.space.prevent="emit('open', suggestion)">
                                        <SparklesIcon
                                            class="h-4 w-4 shrink-0 text-icon-default"
                                            aria-hidden="true" />
                                        <span
                                            class="min-w-0 truncate text-sm"
                                            :class="
                                                suggestion.description
                                                    ? 'text-text-primary'
                                                    : 'text-text-tertiary'
                                            ">
                                            {{ suggestion.description || 'No description' }}
                                        </span>
                                        <span
                                            v-if="suggestion.projectName"
                                            class="flex min-w-0 shrink items-center gap-1.5 text-sm text-text-secondary">
                                            <span
                                                class="h-1.5 w-1.5 shrink-0 rounded-full"
                                                :style="{
                                                    backgroundColor:
                                                        suggestion.projectColor || '#9ca3af',
                                                }"></span>
                                            <span class="truncate">{{
                                                suggestion.projectName
                                            }}</span>
                                        </span>
                                    </div>
                                    <div class="flex shrink-0 items-center gap-1 @lg:gap-2">
                                        <!-- Sized like the entry rows' time range and duration, so the columns line up -->
                                        <span
                                            class="hidden text-center text-sm text-text-secondary @lg:inline"
                                            :class="
                                                organization?.time_format === '12-hours'
                                                    ? 'w-[160px]'
                                                    : 'w-[100px]'
                                            ">
                                            {{ timeRange }}
                                        </span>
                                        <span
                                            class="text-right text-sm font-medium text-text-secondary @lg:mr-2 @lg:w-[80px] @lg:px-1.5">
                                            {{ duration }}
                                        </span>
                                        <button
                                            type="button"
                                            class="rounded-full p-2 text-text-secondary hover:bg-card-background hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                            aria-label="Add suggested time entry"
                                            title="Add"
                                            data-testid="time_entry_suggestion_accept"
                                            @click.stop="emit('accept', suggestion)">
                                            <CheckIcon class="h-4 w-4" />
                                        </button>
                                        <button
                                            type="button"
                                            class="rounded-full p-2 text-text-tertiary hover:bg-card-background hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                            aria-label="Dismiss suggestion"
                                            title="Dismiss"
                                            data-testid="time_entry_suggestion_dismiss"
                                            @click.stop="emit('dismiss', suggestion)">
                                            <XMarkIcon class="h-4 w-4" />
                                        </button>
                                    </div>
                                </div>
                            </TooltipTrigger>
                            <TooltipContent
                                side="bottom"
                                align="start"
                                data-testid="time_entry_suggestion_tooltip">
                                <div class="max-w-[300px]">{{ suggestion.hint }}</div>
                            </TooltipContent>
                        </Tooltip>
                    </TooltipProvider>
                </MainContainer>
            </div>
        </ContextMenuTrigger>
        <ContextMenuContent class="min-w-[160px]">
            <ContextMenuItem
                class="space-x-3"
                data-testid="time_entry_suggestion_menu_accept"
                @select="emit('accept', suggestion)">
                <CheckIcon class="w-4 h-4 text-icon-default" />
                <span>Add Time Entry</span>
            </ContextMenuItem>
            <ContextMenuItem
                class="space-x-3"
                data-testid="time_entry_suggestion_menu_edit"
                @select="emit('open', suggestion)">
                <PencilIcon class="w-4 h-4 text-icon-default" />
                <span>Edit and Add</span>
            </ContextMenuItem>
            <ContextMenuSeparator />
            <ContextMenuItem
                class="space-x-3"
                data-testid="time_entry_suggestion_menu_dismiss"
                @select="emit('dismiss', suggestion)">
                <XMarkIcon class="w-4 h-4 text-icon-default" />
                <span>Dismiss</span>
            </ContextMenuItem>
        </ContextMenuContent>
    </ContextMenu>
</template>

<style scoped>
/* Dashed like the calendar's suggestion cards, so it reads as not yet tracked */
.suggestion-row {
    border: 1px dashed var(--theme-color-input-border);
    background-color: var(--theme-color-card-background);
}
.suggestion-row:hover {
    background-color: color-mix(in srgb, currentColor 4%, var(--theme-color-card-background));
}
</style>
