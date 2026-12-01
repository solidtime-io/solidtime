import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import { queryKeys } from './queryKeys';
import { useProjectsQuery } from './queries';
import { useTimeEntriesDeleteMutation } from './timeEntries/mutations';
import { useCurrentTimeEntrySync, useTimer } from './timeEntries/useTimer';
import { createFakeApiClient, deferred, timeEntry, withSetup } from './testUtils';

let unmount: (() => void) | undefined;

beforeEach(() => {
    localStorage.clear();
});

afterEach(() => {
    unmount?.();
    unmount = undefined;
});

describe('useTimer', () => {
    it('stops a timer whose create is still pending, using the id from the server', async () => {
        const apiClient = createFakeApiClient();
        const create = deferred<{ data: ReturnType<typeof timeEntry> }>();
        apiClient.createTimeEntry.mockReturnValue(create.promise);
        apiClient.updateTimeEntry.mockResolvedValue({ data: timeEntry({ id: 'server-id' }) });
        const setup = withSetup(() => useTimer(), { apiClient });
        unmount = setup.unmount;
        const timer = setup.result;

        timer.currentTimeEntry.value = { ...timer.currentTimeEntry.value, description: 'Race' };
        timer.startTimer();
        expect(timer.isActive.value).toBe(true);
        expect(timer.currentTimeEntry.value.organization_id).toBe('org-1');
        const stopped = timer.stopTimer();

        // The stop waits for the create, as both run in the same mutation scope
        await flushPromises();
        expect(apiClient.updateTimeEntry).not.toHaveBeenCalled();

        create.resolve({ data: timeEntry({ id: 'server-id', description: 'Race' }) });
        await stopped;

        expect(apiClient.createTimeEntry).toHaveBeenCalledWith(
            expect.objectContaining({ description: 'Race', member_id: 'member-1' }),
            { params: { organization: 'org-1' } }
        );
        expect(apiClient.updateTimeEntry).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'server-id', end: expect.any(String) }),
            { params: { organization: 'org-1', timeEntry: 'server-id' } }
        );
        expect(timer.isActive.value).toBe(false);
    });

    it('restores the running timer when stopping fails', async () => {
        const apiClient = createFakeApiClient();
        apiClient.updateTimeEntry.mockRejectedValue(new Error('offline'));
        const setup = withSetup(() => useTimer(), { apiClient });
        unmount = setup.unmount;
        const timer = setup.result;
        const running = timeEntry({ id: 'running' });
        timer.currentTimeEntry.value = running;

        await expect(timer.stopTimer()).rejects.toThrow('offline');
        expect(timer.currentTimeEntry.value).toEqual(running);
    });

    it('switches to the organization of a timer running elsewhere when stopping it', async () => {
        const apiClient = createFakeApiClient();
        apiClient.updateTimeEntry.mockResolvedValue({ data: timeEntry() });
        const selectOrganization = vi.fn();
        const setup = withSetup(() => useTimer(), { apiClient, selectOrganization });
        unmount = setup.unmount;
        setup.result.currentTimeEntry.value = timeEntry({ organization_id: 'org-2' });

        await setup.result.stopTimer();

        expect(selectOrganization).toHaveBeenCalledWith('org-2');
        expect(apiClient.updateTimeEntry).toHaveBeenCalledWith(expect.anything(), {
            params: { organization: 'org-2', timeEntry: 'entry-1' },
        });
    });

    it('continues the last work entry', async () => {
        const apiClient = createFakeApiClient();
        apiClient.createTimeEntry.mockResolvedValue({ data: timeEntry({ id: 'new' }) });
        const setup = withSetup(() => useTimer(), { apiClient });
        unmount = setup.unmount;
        setup.result.lastTimeEntry.value = timeEntry({
            description: 'Last',
            project_id: 'project-1',
            end: '2026-07-14T11:00:00Z',
        });

        setup.result.continueLastTimer();
        await flushPromises();

        expect(apiClient.createTimeEntry).toHaveBeenCalledWith(
            expect.objectContaining({ description: 'Last', project_id: 'project-1', end: null }),
            expect.anything()
        );
    });

    it('stops the work timer before starting a break', async () => {
        const apiClient = createFakeApiClient();
        apiClient.updateTimeEntry.mockResolvedValue({ data: timeEntry() });
        apiClient.createTimeEntry.mockResolvedValue({ data: timeEntry({ id: 'break' }) });
        const setup = withSetup(() => useTimer(), { apiClient });
        unmount = setup.unmount;
        setup.result.currentTimeEntry.value = timeEntry({ id: 'work' });

        setup.result.startBreak();
        expect(setup.result.isOnBreak.value).toBe(true);
        await flushPromises();

        const stopEnd = apiClient.updateTimeEntry.mock.calls[0]![0].end;
        const breakStart = apiClient.createTimeEntry.mock.calls[0]![0].start;
        expect(stopEnd).toBe(breakStart);
        expect(apiClient.createTimeEntry.mock.calls[0]![0].type).toBe('break');
    });
});

describe('useTimeEntriesDeleteMutation', () => {
    it('deletes all entries in one request and removes them from cached lists', async () => {
        const apiClient = createFakeApiClient();
        const request = deferred<unknown>();
        apiClient.deleteTimeEntries.mockReturnValue(request.promise);
        const setup = withSetup(() => useTimeEntriesDeleteMutation(), { apiClient });
        unmount = setup.unmount;
        const listKey = [...queryKeys.timeEntries, 'org-1'];
        setup.queryClient.setQueryData(listKey, {
            data: [timeEntry({ id: 'a' }), timeEntry({ id: 'b' }), timeEntry({ id: 'c' })],
        });

        setup.result.mutate([timeEntry({ id: 'a' }), timeEntry({ id: 'b' })]);
        await flushPromises();

        expect(apiClient.deleteTimeEntries).toHaveBeenCalledOnce();
        expect(apiClient.deleteTimeEntries).toHaveBeenCalledWith(undefined, {
            queries: { ids: ['a', 'b'] },
            params: { organization: 'org-1' },
        });
        const cached = setup.queryClient.getQueryData<{ data: { id: string }[] }>(listKey);
        expect(cached?.data.map((entry) => entry.id)).toEqual(['c']);
        request.resolve({});
    });

    it('restores the cached lists when the delete fails', async () => {
        const apiClient = createFakeApiClient();
        apiClient.deleteTimeEntries.mockRejectedValue(new Error('offline'));
        const setup = withSetup(() => useTimeEntriesDeleteMutation(), { apiClient });
        unmount = setup.unmount;
        const listKey = [...queryKeys.timeEntries, 'org-1'];
        const list = { data: [timeEntry({ id: 'a' })] };
        setup.queryClient.setQueryData(listKey, list);
        // Keep the restored data observable, invalidation would refetch otherwise
        vi.spyOn(setup.queryClient, 'invalidateQueries').mockResolvedValue();

        await expect(setup.result.mutateAsync([timeEntry({ id: 'a' })])).rejects.toThrow();

        expect(setup.queryClient.getQueryData(listKey)).toEqual(list);
    });
});

describe('useProjectsQuery', () => {
    it('loads every page of projects', async () => {
        const apiClient = createFakeApiClient();
        apiClient.getProjects.mockImplementation(({ queries }: { queries: { page: number } }) =>
            Promise.resolve({
                data: [{ id: `project-${queries.page}` }],
                meta: { per_page: 1, last_page: 2 },
            })
        );
        const setup = withSetup(() => useProjectsQuery(), { apiClient });
        unmount = setup.unmount;

        await vi.waitFor(() => expect(setup.result.projects.value).toHaveLength(2));
        expect(apiClient.getProjects).toHaveBeenCalledWith({
            params: { organization: 'org-1' },
            queries: { archived: 'all', page: 2 },
        });
    });
});

describe('useCurrentTimeEntrySync', () => {
    it('shows a timer started elsewhere and clears it once it is stopped there', async () => {
        const apiClient = createFakeApiClient();
        apiClient.getMyActiveTimeEntry.mockResolvedValue({ data: timeEntry({ id: 'remote' }) });
        const setup = withSetup(() => ({ timer: useTimer(), query: useCurrentTimeEntrySync() }), {
            apiClient,
        });
        unmount = setup.unmount;
        const { timer, query } = setup.result;

        await vi.waitFor(() => expect(timer.currentTimeEntry.value.id).toBe('remote'));

        apiClient.getMyActiveTimeEntry.mockRejectedValue(
            Object.assign(new Error('No active time entry'), { response: { status: 404 } })
        );
        await query.refetch();
        await vi.waitFor(() => expect(timer.currentTimeEntry.value.id).toBe(''));
    });

    it('keeps an entry the user is preparing when nothing is running', async () => {
        const apiClient = createFakeApiClient();
        apiClient.getMyActiveTimeEntry.mockResolvedValue({ data: null });
        const setup = withSetup(() => ({ timer: useTimer(), query: useCurrentTimeEntrySync() }), {
            apiClient,
        });
        unmount = setup.unmount;
        setup.result.timer.currentTimeEntry.value = {
            ...setup.result.timer.currentTimeEntry.value,
            description: 'Draft',
        };

        await vi.waitFor(() => expect(apiClient.getMyActiveTimeEntry).toHaveBeenCalled());
        await flushPromises();
        expect(setup.result.timer.currentTimeEntry.value.description).toBe('Draft');
    });
});
