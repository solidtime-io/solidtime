<script setup lang="ts">
import DateRangeNavigator from '../Input/DateRangeNavigator.vue';
import CalendarSettingsPopover from './CalendarSettingsPopover.vue';
import type { CalendarSettings } from './calendarSettings';

defineProps<{
    rangeLabel: string;
    monthLabel: string;
    activeView: string;
    settings: CalendarSettings;
    showActivitySetting?: boolean;
}>();

const emit = defineEmits<{
    prev: [];
    next: [];
    today: [];
    'change-view': [view: string];
    'update:settings': [value: CalendarSettings];
}>();
</script>

<template>
    <div class="flex items-center justify-between bg-default-background px-2 py-1.5">
        <div class="px-2 text-lg font-semibold text-text-primary" data-testid="calendar_month">
            {{ monthLabel }}
        </div>

        <!-- Right: date range and settings (which holds the week/day view) -->
        <div class="flex items-center gap-1">
            <DateRangeNavigator
                :label="rangeLabel"
                trigger-test-id="calendar-title"
                trigger-aria-label="today"
                @previous="emit('prev')"
                @next="emit('next')"
                @select="emit('today')" />
            <CalendarSettingsPopover
                :settings="settings"
                :active-view="activeView"
                :show-activity-setting="showActivitySetting"
                @change-view="(v) => emit('change-view', v)"
                @update:settings="(v) => emit('update:settings', v)" />
        </div>
    </div>
</template>
