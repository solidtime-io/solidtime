import { useIsMutating, useQuery, useQueryClient } from '@tanstack/vue-query';
import { useStorage } from '@vueuse/core';
import { computed, toValue, watch } from 'vue';
import type { CreateTimeEntryBody, TimeEntry } from '@/packages/api/src';
import dayjs from 'dayjs';
import { useSolidtimeContext } from '../context';
import { queryKeys } from '../queryKeys';
import { useTimeEntryCreateMutation, useTimeEntryStopMutation } from './mutations';
import { emptyTimeEntry } from './timeEntry';

/**
 * The running time entry (or the one being prepared) and the last work entry,
 * persisted in local storage so they survive a reload and are shared between
 * windows of the same app.
 */
export function useTimerState() {
    const currentTimeEntry = useStorage<TimeEntry>('currentTimeEntry', { ...emptyTimeEntry });
    const lastTimeEntry = useStorage<TimeEntry>('lastTimeEntry', { ...emptyTimeEntry });
    return { currentTimeEntry, lastTimeEntry };
}

/**
 * Starting, stopping and continuing timers, including breaks.
 */
export function useTimer() {
    const { currentTimeEntry, lastTimeEntry } = useTimerState();
    const { currentOrganizationId, currentMembershipId, selectOrganization } =
        useSolidtimeContext();

    const timeEntryStop = useTimeEntryStopMutation();
    const timeEntryCreate = useTimeEntryCreateMutation();
    const queryClient = useQueryClient();

    const isActive = computed(() => {
        if (!currentTimeEntry.value) {
            return false;
        }
        return (
            currentTimeEntry.value.start !== '' &&
            currentTimeEntry.value.start !== null &&
            currentTimeEntry.value.end === null
        );
    });

    const isOnBreak = computed(() => isActive.value && currentTimeEntry.value.type === 'break');

    function createRunningEntry(values: Partial<TimeEntry>, start: string) {
        currentTimeEntry.value = {
            ...emptyTimeEntry,
            organization_id: toValue(currentOrganizationId) ?? '',
            ...values,
            id: crypto.randomUUID(),
            start,
        };
        timeEntryCreate.mutate({
            ...currentTimeEntry.value,
            member_id: toValue(currentMembershipId) ?? '',
        } as CreateTimeEntryBody);
    }

    /**
     * Stops the running timer.
     * @param endTime - Optional end time (ISO string), defaults to now
     */
    async function stopTimer(endTime?: string) {
        const stoppedTimeEntry = { ...currentTimeEntry.value };
        if (stoppedTimeEntry.id === '') {
            // The entry may still be creating, pick up its optimistic id from
            // the query cache so the queued stop can resolve it to the real one
            const cached = queryClient.getQueryData<{ data: TimeEntry }>(
                queryKeys.currentTimeEntry
            );
            if (cached?.data?.id && cached.data.start === stoppedTimeEntry.start) {
                stoppedTimeEntry.id = cached.data.id;
            }
        }
        if (
            stoppedTimeEntry.organization_id &&
            stoppedTimeEntry.organization_id !== toValue(currentOrganizationId)
        ) {
            selectOrganization?.(stoppedTimeEntry.organization_id);
        }
        currentTimeEntry.value = { ...emptyTimeEntry };

        try {
            await timeEntryStop.mutateAsync({
                ...stoppedTimeEntry,
                end: dayjs(endTime).utc().format(),
            });
        } catch (error) {
            // The server still has this entry running, put the UI back in
            // sync unless another entry (e.g. a break) was started meanwhile
            if (currentTimeEntry.value.start === '' && currentTimeEntry.value.id === '') {
                currentTimeEntry.value = stoppedTimeEntry;
            }
            throw error;
        }
    }

    /**
     * Starts a timer with the values currently entered for the running entry
     * (description, project, task, ...).
     */
    function startTimer() {
        const current = currentTimeEntry.value;
        createRunningEntry(
            {
                project_id: current.project_id,
                task_id: current.task_id,
                description: current.description,
                tags: current.tags,
                billable: current.billable,
            },
            dayjs().utc().format()
        );
    }

    /**
     * Starts a timer with the values of the last work entry, e.g. from a tray,
     * widget or after discarding idle time.
     */
    function continueLastTimer() {
        const last = lastTimeEntry.value;
        if (last && last.start) {
            createRunningEntry(
                {
                    organization_id: last.organization_id || toValue(currentOrganizationId) || '',
                    project_id: last.project_id,
                    task_id: last.task_id,
                    description: last.description,
                    tags: last.tags,
                    billable: last.billable,
                },
                dayjs().utc().format()
            );
        } else {
            createRunningEntry({}, dayjs().utc().format());
        }
    }

    /**
     * Stops the running work timer (if any) and starts a break. Both use one
     * timestamp, so the entries touch exactly.
     */
    function startBreak() {
        if (isOnBreak.value) {
            return;
        }
        const switchTime = dayjs().utc().format();
        if (isActive.value) {
            // The mutation scope sends the stop before the create below,
            // so the UI does not need to wait for the network
            stopTimer(switchTime).catch((error) => {
                console.error('Failed to stop the running timer before the break', error);
            });
        }
        createRunningEntry({ billable: false, type: 'break' }, switchTime);
    }

    /**
     * Stops the running break and starts a work timer with the values of the
     * given time entry.
     */
    function resumeWorkAfterBreak(timeEntry: TimeEntry) {
        // Never start a second work entry next to a running one (double-click race)
        if (isActive.value && !isOnBreak.value) {
            return;
        }
        if (isOnBreak.value) {
            stopTimer().catch((error) => {
                console.error('Failed to stop the break before resuming work', error);
            });
        }
        createRunningEntry(
            {
                project_id: timeEntry.project_id,
                task_id: timeEntry.task_id,
                description: timeEntry.description,
                tags: timeEntry.tags,
                billable: timeEntry.billable,
            },
            dayjs().utc().format()
        );
    }

    return {
        currentTimeEntry,
        lastTimeEntry,
        isActive,
        isOnBreak,
        stopTimer,
        startTimer,
        continueLastTimer,
        startBreak,
        resumeWorkAfterBreak,
        timeEntryStop,
        timeEntryCreate,
    };
}

/**
 * Fetches the running time entry from the server and keeps the local timer
 * state in sync with it, e.g. when the timer was started or stopped in
 * another app.
 */
export function useCurrentTimeEntrySync() {
    const { apiClient } = useSolidtimeContext();
    const { currentTimeEntry } = useTimerState();

    const pendingTimeEntryMutations = useIsMutating({
        predicate: (mutation) => mutation.options.scope?.id === 'timeEntry',
    });

    const query = useQuery({
        queryKey: queryKeys.currentTimeEntry,
        queryFn: () => apiClient().getMyActiveTimeEntry({}),
        // Always refetch on focus to catch changes made elsewhere
        staleTime: 0,
        // While time entry mutations are in flight the server state is
        // behind, the query refetches once the mutation queue has drained
        enabled: computed(() => pendingTimeEntryMutations.value === 0),
    });

    function reconcile() {
        if (query.isError.value) {
            // The server answers 404 when no entry is running. Only reset a
            // started timer, keep an entry the user is preparing (no id yet)
            if (currentTimeEntry.value.id !== '') {
                currentTimeEntry.value = { ...emptyTimeEntry };
            }
            return;
        }
        const running = query.data.value?.data;
        if (running) {
            currentTimeEntry.value = { ...running };
        } else if (currentTimeEntry.value.id !== '') {
            currentTimeEntry.value = { ...emptyTimeEntry };
        }
    }

    // The timestamps change on every settled fetch, even when the data stays
    // the same, a watch on the data would miss a refetch with an unchanged result
    watch([query.dataUpdatedAt, query.errorUpdatedAt], reconcile);

    return query;
}
