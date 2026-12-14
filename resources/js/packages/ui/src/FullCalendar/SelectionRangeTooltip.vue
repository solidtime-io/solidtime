<script setup lang="ts">
import { computed, inject, onMounted, onUnmounted, ref, type ComputedRef } from 'vue';
import type { Dayjs } from 'dayjs';
import type { Organization } from '@/packages/api/src';
import { formatHumanReadableDuration, formatStartEnd } from '../utils/time';
import ActivitySummaryList from './ActivitySummaryList.vue';
import type { ActivityPeriod } from './activityTypes';
import { parseActivityPeriods, summarizeActivity } from './activitySummary';

// Floating card shown next to the cursor while dragging out a new time entry:
// the selected range plus the activity tracked inside it.
const props = defineProps<{
    start: Dayjs;
    end: Dayjs;
    activityPeriods: ActivityPeriod[];
}>();

// Follows the cursor itself (at most once per frame), so the calendar doesn't
// re-render on every pointer move
const position = ref<{ x: number; y: number } | null>(null);
let pending: { x: number; y: number } | null = null;
let frame = 0;
function onPointerMove(e: PointerEvent) {
    pending = { x: e.clientX, y: e.clientY };
    if (frame) return;
    frame = requestAnimationFrame(() => {
        frame = 0;
        position.value = pending;
    });
}
onMounted(() => document.addEventListener('pointermove', onPointerMove));
onUnmounted(() => {
    document.removeEventListener('pointermove', onPointerMove);
    if (frame) cancelAnimationFrame(frame);
});

const organization = inject('organization') as ComputedRef<Organization | undefined> | undefined;

const rangeLabel = computed(() =>
    formatStartEnd(
        props.start.utc().format(),
        props.end.utc().format(),
        organization?.value?.time_format
    )
);

const durationLabel = computed(() =>
    formatHumanReadableDuration(
        props.end.diff(props.start, 'second'),
        organization?.value?.interval_format,
        organization?.value?.number_format
    )
);

const parsedPeriods = computed(() => parseActivityPeriods(props.activityPeriods));

const rangeStartMs = computed(() => props.start.valueOf());
const rangeEndMs = computed(() => props.end.valueOf());

// Only recomputes when the snapped range changes, not on every pointer move
const summary = computed(() =>
    summarizeActivity(parsedPeriods.value, rangeStartMs.value, rangeEndMs.value)
);

const activeLabel = computed(() =>
    formatHumanReadableDuration(
        Math.round(summary.value.activeSeconds),
        organization?.value?.interval_format,
        organization?.value?.number_format
    )
);
</script>

<template>
    <Teleport to="body">
        <div
            v-if="position"
            class="pointer-events-none fixed z-50 max-w-[300px] rounded-md border border-border bg-primary px-3 py-1.5 text-xs text-primary-foreground shadow-dropdown"
            :style="{ left: position.x + 14 + 'px', top: position.y + 14 + 'px' }"
            data-testid="calendar_selection_tooltip">
            <div class="font-semibold">{{ rangeLabel }} · {{ durationLabel }}</div>
            <ActivitySummaryList :summary="summary" :active-label="activeLabel" />
        </div>
    </Teleport>
</template>
