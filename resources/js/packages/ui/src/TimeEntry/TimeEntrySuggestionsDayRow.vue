<script setup lang="ts">
import { computed, inject, type ComputedRef } from 'vue';
import { SparklesIcon } from '@heroicons/vue/20/solid';
import type { Organization } from '@/packages/api/src';
import MainContainer from '@/packages/ui/src/MainContainer.vue';
import type { CalendarSuggestion } from '@/packages/ui/src/FullCalendar/suggestionTypes';
import { formatHumanReadableDuration, getLocalizedDayJs } from '@/packages/ui/src/utils/time';

// The row under a day heading that opens the day's suggestions: a rounded ghost
// button in the text column, with the count and their total
const props = defineProps<{
    suggestions: CalendarSuggestion[];
}>();

const emit = defineEmits<{ open: [] }>();

const organization = inject<ComputedRef<Organization>>('organization');

const countLabel = computed(
    () =>
        `${props.suggestions.length} suggested ${props.suggestions.length === 1 ? 'entry' : 'entries'}`
);
const totalDuration = computed(() =>
    formatHumanReadableDuration(
        props.suggestions.reduce(
            (sum, s) => sum + getLocalizedDayJs(s.end).diff(getLocalizedDayJs(s.start), 'second'),
            0
        ),
        organization?.value?.interval_format,
        organization?.value?.number_format
    )
);
</script>

<template>
    <div class="border-b border-default-background-separator bg-row-background">
        <MainContainer>
            <div class="flex h-8 items-center">
                <button
                    type="button"
                    class="-ml-1.5 flex items-center gap-2 rounded-full py-0.5 pl-1.5 pr-3 text-sm text-text-secondary transition-colors hover:bg-tertiary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-haspopup="dialog"
                    data-testid="time_entry_suggestions_row"
                    @click="emit('open')">
                    <span class="flex w-5 shrink-0 justify-center">
                        <SparklesIcon class="h-3.5 w-3.5 text-text-tertiary" />
                    </span>
                    <span>{{ countLabel }}</span>
                    <span class="text-text-tertiary">{{ totalDuration }}</span>
                </button>
            </div>
        </MainContainer>
    </div>
</template>
