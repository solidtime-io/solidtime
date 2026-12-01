import { createApp, ref, type Ref } from 'vue';
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query';
import { vi } from 'vitest';
import type { TimeEntry } from '@/packages/api/src';
import { SolidtimeComposables, type SolidtimeApiClient } from './context';

export function timeEntry(overrides: Partial<TimeEntry> = {}): TimeEntry {
    return {
        id: 'entry-1',
        description: 'Work',
        user_id: 'user-1',
        start: '2026-07-14T10:00:00Z',
        end: null,
        duration: null,
        task_id: null,
        project_id: null,
        tags: [],
        billable: false,
        type: 'work',
        organization_id: 'org-1',
        ...overrides,
    } as TimeEntry;
}

export function createFakeApiClient() {
    return {
        createTimeEntry: vi.fn(),
        updateTimeEntry: vi.fn(),
        deleteTimeEntry: vi.fn(),
        deleteTimeEntries: vi.fn(),
        updateMultipleTimeEntries: vi.fn(),
        getMyActiveTimeEntry: vi.fn(),
        getProjects: vi.fn(),
        getTasks: vi.fn(),
        getTags: vi.fn(),
        getClients: vi.fn(),
    };
}

export type FakeApiClient = ReturnType<typeof createFakeApiClient>;

/**
 * Runs a composable inside a Vue app with vue-query and the
 * SolidtimeComposables plugin installed.
 */
export function withSetup<T>(
    composable: () => T,
    options: {
        apiClient?: FakeApiClient;
        organizationId?: Ref<string | null>;
        selectOrganization?: (organizationId: string) => void;
    } = {}
) {
    const apiClient = options.apiClient ?? createFakeApiClient();
    const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    let result!: T;
    const app = createApp({
        setup() {
            result = composable();
            return () => null;
        },
    });
    app.use(VueQueryPlugin, { queryClient });
    app.use(SolidtimeComposables, {
        apiClient: () => apiClient as unknown as SolidtimeApiClient,
        currentOrganizationId: options.organizationId ?? ref('org-1'),
        currentMembershipId: ref('member-1'),
        selectOrganization: options.selectOrganization,
    });
    app.mount(document.createElement('div'));
    return { result, apiClient, queryClient, unmount: () => app.unmount() };
}

export function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
}
