<script setup lang="ts">
import { activityKey } from './activityRuns';
import type { ActivitySummary } from './activitySummary';

// The apps active in a range with their share, for tooltips
defineProps<{
    summary: ActivitySummary;
    activeLabel: string;
}>();
</script>

<template>
    <template v-if="summary.activities.length">
        <div class="mt-0.5 opacity-70">{{ activeLabel }} active</div>
        <div
            v-for="activity in summary.activities"
            :key="activityKey(activity)"
            class="mt-1 flex items-center gap-1.5 text-[11px] opacity-90">
            <img
                v-if="activity.icon"
                :src="activity.icon"
                :alt="activity.appName"
                class="h-4 w-4 shrink-0 rounded-sm" />
            <div
                v-else
                class="flex h-4 w-4 shrink-0 items-center justify-center rounded-sm bg-white/10 text-[8px]">
                {{ activity.appName.charAt(0).toUpperCase() }}
            </div>
            <span class="flex-1 overflow-hidden text-ellipsis whitespace-nowrap">
                {{ Math.round(activity.share * 100) }}%
                {{ activity.label ? `${activity.appName} - ${activity.label}` : activity.appName }}
            </span>
        </div>
    </template>
</template>
