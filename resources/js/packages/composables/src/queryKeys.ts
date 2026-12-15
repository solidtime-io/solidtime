/**
 * Query keys shared by all apps, so that invalidations from shared composables
 * reach the queries of every app. Lists are keyed by organization.
 */
export const queryKeys = {
    projects: (organizationId?: string | null) => ['projects', organizationId] as const,
    tasks: (organizationId?: string | null) => ['tasks', organizationId] as const,
    tags: (organizationId?: string | null) => ['tags', organizationId] as const,
    clients: (organizationId?: string | null) => ['clients', organizationId] as const,
    /**
     * Prefix of every time entry list. Lists are keyed from general to
     * specific: `['timeEntries', organizationId, kind, filters]`, so a prefix
     * of `['timeEntries', organizationId]` reaches all lists of an organization.
     */
    timeEntries: ['timeEntries'] as const,
    /**
     * The newest-first list of the time page, the only list a stopped entry is
     * inserted into. Apps may append filters, e.g. the member.
     */
    timeEntryList: (organizationId?: string | null) =>
        ['timeEntries', organizationId, 'infinite'] as const,
    currentTimeEntry: ['currentTimeEntry'] as const,
};
