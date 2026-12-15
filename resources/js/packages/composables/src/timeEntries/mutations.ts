import { useMutation, useQueryClient } from '@tanstack/vue-query';
import { toValue } from 'vue';
import type {
    CreateTimeEntryBody,
    TimeEntry,
    UpdateMultipleTimeEntriesChangeset,
} from '@/packages/api/src';
import { useSolidtimeContext } from '../context';
import { queryKeys } from '../queryKeys';
import { invalidateTimeEntries, updateTimeEntryLists } from './cache';
import { emptyTimeEntry } from './timeEntry';

/**
 * All time entry mutations share one scope, so they run one after another in
 * the order they were triggered (e.g. a stop is sent after the create of the
 * same entry has finished).
 */
const scope = { id: 'timeEntry' };

/**
 * Maps the optimistic id of an entry that was created on the client to the id
 * the server assigned, so queued mutations of that entry reach the server.
 */
const serverIds: Record<string, string> = {};

export function resolveTimeEntryId(id: string): string {
    return serverIds[id] ?? id;
}

function requireOrganizationId(organizationId: string | null | undefined, action: string) {
    if (!organizationId) {
        throw new Error(`No organization id - ${action}`);
    }
    return organizationId;
}

export function useTimeEntryCreateMutation() {
    const queryClient = useQueryClient();
    const { apiClient, currentOrganizationId } = useSolidtimeContext();

    // Each submission gets its own body and organization snapshot. Keeping the
    // organization separate avoids adding client-only metadata to the API body.
    const organizations = new WeakMap<CreateTimeEntryBody, string | null | undefined>();
    function captureOrganization(timeEntry: CreateTimeEntryBody) {
        const variables = { ...timeEntry };
        organizations.set(variables, toValue(currentOrganizationId));
        return variables;
    }

    const mutation = useMutation({
        scope,
        mutationFn: (timeEntry: CreateTimeEntryBody) => {
            const organization = requireOrganizationId(
                organizations.get(timeEntry),
                'create time entry'
            );
            return apiClient().createTimeEntry(timeEntry, { params: { organization } });
        },
        onMutate: async (variables) => {
            // Reuse the caller's optimistic id so the entry is stoppable before the POST settles
            const callerId = (variables as { id?: string }).id;
            const optimisticTimeEntry = {
                data: {
                    ...variables,
                    organization_id: organizations.get(variables) ?? '',
                    id: callerId ? callerId : crypto.randomUUID(),
                },
            };
            // Entries with an end (e.g. added manually) are not the running timer
            if (!variables.end) {
                await queryClient.cancelQueries({ queryKey: queryKeys.currentTimeEntry });
                queryClient.setQueryData(queryKeys.currentTimeEntry, () => optimisticTimeEntry);
            }
            return { optimisticTimeEntry };
        },
        onSuccess: (data, _variables, context) => {
            serverIds[context.optimisticTimeEntry.data.id] = data.data.id;
        },
        onSettled: () => invalidateTimeEntries(queryClient),
    });

    return {
        ...mutation,
        mutate: (...[timeEntry, options]: Parameters<typeof mutation.mutate>) =>
            mutation.mutate(captureOrganization(timeEntry), options),
        mutateAsync: (...[timeEntry, options]: Parameters<typeof mutation.mutateAsync>) =>
            mutation.mutateAsync(captureOrganization(timeEntry), options),
    };
}

export function useTimeEntryStopMutation() {
    const queryClient = useQueryClient();
    const { apiClient } = useSolidtimeContext();

    return useMutation({
        scope,
        mutationFn: (timeEntry: TimeEntry) => {
            const organization = requireOrganizationId(
                timeEntry.organization_id,
                'stop time entry'
            );
            if (timeEntry.id === '') {
                throw new Error('No time entry id - stop time entry');
            }
            const id = resolveTimeEntryId(timeEntry.id);
            return apiClient().updateTimeEntry(
                { ...timeEntry, id },
                { params: { organization, timeEntry: id } }
            );
        },
        onMutate: async (timeEntry: TimeEntry) => {
            await queryClient.cancelQueries({ queryKey: queryKeys.currentTimeEntry });
            const organizationKey = [...queryKeys.timeEntries, timeEntry.organization_id];
            const listKey = queryKeys.timeEntryList(timeEntry.organization_id);
            const restoreLists = await updateTimeEntryLists(
                queryClient,
                (entries, pageIndex, queryKey) => {
                    if (entries.some((entry) => entry.id === timeEntry.id)) {
                        return entries.map((entry) =>
                            entry.id === timeEntry.id ? timeEntry : entry
                        );
                    }
                    // Only prepend to the time page list. The calendar and other
                    // ranged lists refetch on settle to establish membership.
                    const isList = listKey.every((part, index) => queryKey[index] === part);
                    return isList && pageIndex === 0 ? [timeEntry, ...entries] : entries;
                },
                organizationKey
            );
            // Only clear the running entry if the cache still holds the entry
            // being stopped, a follow-up create (e.g. a break) may have
            // already written its optimistic entry here
            queryClient.setQueryData(queryKeys.currentTimeEntry, (old: unknown) => {
                const oldEntry = (
                    old && typeof old === 'object' && 'data' in old
                        ? (old as { data: TimeEntry }).data
                        : old
                ) as TimeEntry | undefined;
                if (oldEntry?.id && oldEntry.id !== timeEntry.id) {
                    return old;
                }
                return emptyTimeEntry;
            });
            return { restoreLists };
        },
        onError: (_error, _timeEntry, context) => context?.restoreLists(),
        onSettled: () => invalidateTimeEntries(queryClient),
    });
}

export function useTimeEntryUpdateMutation() {
    const queryClient = useQueryClient();
    const { apiClient } = useSolidtimeContext();

    return useMutation({
        scope,
        mutationFn: (timeEntry: TimeEntry) => {
            const organization = requireOrganizationId(
                timeEntry.organization_id,
                'update time entry'
            );
            if (timeEntry.id === '') {
                throw new Error('No time entry id - update time entry');
            }
            const id = resolveTimeEntryId(timeEntry.id);
            return apiClient().updateTimeEntry(
                { ...timeEntry, id },
                { params: { organization, timeEntry: id } }
            );
        },
        onMutate: async (timeEntry: TimeEntry) => {
            const restoreLists = await updateTimeEntryLists(queryClient, (entries) =>
                entries.map((entry) => (entry.id === timeEntry.id ? { ...timeEntry } : entry))
            );
            return { restoreLists };
        },
        onError: (_error, _timeEntry, context) => context?.restoreLists(),
        // The edited entry may be the running one
        onSettled: () => invalidateTimeEntries(queryClient),
    });
}

export function useCurrentTimeEntryUpdateMutation() {
    const queryClient = useQueryClient();
    const { apiClient } = useSolidtimeContext();

    return useMutation({
        scope,
        mutationFn: (timeEntry: TimeEntry) => {
            const organization = requireOrganizationId(
                timeEntry.organization_id,
                'update current time entry'
            );
            if (timeEntry.id === '') {
                throw new Error('No time entry id - update current time entry');
            }
            const id = resolveTimeEntryId(timeEntry.id);
            return apiClient().updateTimeEntry(
                { ...timeEntry, id },
                { params: { organization, timeEntry: id } }
            );
        },
        onMutate: async (timeEntry: TimeEntry) => {
            await queryClient.cancelQueries({ queryKey: queryKeys.currentTimeEntry });
            queryClient.setQueryData(queryKeys.currentTimeEntry, () => ({
                data: { ...timeEntry },
            }));
        },
        onSettled: () => invalidateTimeEntries(queryClient),
    });
}

export function useTimeEntriesUpdateMutation() {
    const queryClient = useQueryClient();
    const { apiClient, currentOrganizationId } = useSolidtimeContext();

    return useMutation({
        scope,
        mutationFn: ({
            ids,
            changes,
        }: {
            ids: string[];
            changes: UpdateMultipleTimeEntriesChangeset;
        }) => {
            const organization = requireOrganizationId(
                toValue(currentOrganizationId),
                'update time entries'
            );
            return apiClient().updateMultipleTimeEntries(
                { ids: ids.map(resolveTimeEntryId), changes },
                { params: { organization } }
            );
        },
        onMutate: async ({ ids, changes }) => {
            const restoreLists = await updateTimeEntryLists(queryClient, (entries) =>
                entries.map((entry) =>
                    ids.includes(entry.id) ? ({ ...entry, ...changes } as TimeEntry) : entry
                )
            );
            return { restoreLists };
        },
        onError: (_error, _variables, context) => context?.restoreLists(),
        onSettled: () => invalidateTimeEntries(queryClient),
    });
}

export function useTimeEntriesDeleteMutation() {
    const queryClient = useQueryClient();
    const { apiClient } = useSolidtimeContext();

    return useMutation({
        scope,
        mutationFn: (timeEntries: TimeEntry[]) => {
            const organization = requireOrganizationId(
                timeEntries[0]?.organization_id,
                'delete time entries'
            );
            return apiClient().deleteTimeEntries(undefined, {
                queries: { ids: timeEntries.map((entry) => resolveTimeEntryId(entry.id)) },
                params: { organization },
            });
        },
        onMutate: async (timeEntries: TimeEntry[]) => {
            const ids = timeEntries.map((entry) => entry.id);
            const restoreLists = await updateTimeEntryLists(queryClient, (entries) =>
                entries.filter((entry) => !ids.includes(entry.id))
            );
            return { restoreLists };
        },
        onError: (_error, _timeEntries, context) => context?.restoreLists(),
        // A deleted entry may be the running one
        onSettled: () => invalidateTimeEntries(queryClient),
    });
}

export function useTimeEntryDeleteMutation() {
    const queryClient = useQueryClient();
    const { apiClient } = useSolidtimeContext();

    return useMutation({
        scope,
        mutationFn: (timeEntry: TimeEntry) => {
            const organization = requireOrganizationId(
                timeEntry.organization_id,
                'delete time entry'
            );
            const id = resolveTimeEntryId(timeEntry.id);
            return apiClient().deleteTimeEntry(undefined, {
                params: { organization, timeEntry: id },
            });
        },
        onMutate: async (timeEntry: TimeEntry) => {
            const restoreLists = await updateTimeEntryLists(queryClient, (entries) =>
                entries.filter((entry) => entry.id !== timeEntry.id)
            );
            return { restoreLists };
        },
        onError: (_error, _timeEntry, context) => context?.restoreLists(),
        onSettled: () => invalidateTimeEntries(queryClient),
    });
}
