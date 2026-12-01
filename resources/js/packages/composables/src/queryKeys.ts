/**
 * Query keys shared by all apps, so that invalidations from shared composables
 * reach the queries of every app. Lists are keyed by organization.
 */
export const queryKeys = {
    projects: (organizationId?: string | null) => ['projects', organizationId] as const,
    tasks: (organizationId?: string | null) => ['tasks', organizationId] as const,
    tags: (organizationId?: string | null) => ['tags', organizationId] as const,
    clients: (organizationId?: string | null) => ['clients', organizationId] as const,
    /** Prefix of every time entry list (paginated, infinite or calendar) */
    timeEntries: ['timeEntries'] as const,
    currentTimeEntry: ['currentTimeEntry'] as const,
};
