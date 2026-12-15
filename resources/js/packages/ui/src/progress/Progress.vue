<script setup lang="ts">
import { cn } from '../utils/cn';
import { ProgressIndicator, ProgressRoot, type ProgressRootProps } from 'reka-ui';
import { computed, type HTMLAttributes } from 'vue';

const props = withDefaults(
    defineProps<
        ProgressRootProps & {
            class?: HTMLAttributes['class'];
            /** Fill color, e.g. an app's color; defaults to the accent color. */
            color?: string;
        }
    >(),
    {
        modelValue: 0,
        class: undefined,
        color: undefined,
    }
);

const delegatedProps = computed(() => {
    const { class: _, color: __, ...delegated } = props;

    return delegated;
});

// Same look as the goal progress bars. Any value above zero stays visible as a short
// sliver instead of a fill too thin to see.
const indicatorWidth = computed(() => {
    const value = Math.min(100, Math.max(0, props.modelValue ?? 0));
    return value > 0 ? `max(${value}%, 3px)` : '0';
});
</script>

<template>
    <ProgressRoot
        v-bind="delegatedProps"
        :class="cn('relative h-1 w-full overflow-hidden rounded bg-tertiary', props.class)">
        <ProgressIndicator
            class="h-full rounded transition-all duration-500"
            :class="color ? '' : 'bg-accent-200'"
            :style="{ width: indicatorWidth, backgroundColor: color }" />
    </ProgressRoot>
</template>
