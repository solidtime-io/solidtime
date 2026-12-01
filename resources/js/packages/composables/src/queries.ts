import { useQuery } from '@tanstack/vue-query';
import { computed, toValue } from 'vue';
import type { Client, Project, Tag, Task } from '@/packages/api/src';
import { useSolidtimeContext } from './context';
import { fetchAllPages } from './fetchAllPages';
import { queryKeys } from './queryKeys';

/**
 * Lists of an organization's projects, tasks, tags and clients. All pages are
 * loaded, since the API returns only a page (15 items by default) at a time.
 */

function useOrganizationListQuery<T>(
    key: (organizationId: string | null | undefined) => readonly unknown[],
    fetchAll: (organizationId: string) => Promise<T[]>
) {
    const { currentOrganizationId } = useSolidtimeContext();
    const organizationId = computed(() => toValue(currentOrganizationId));

    const query = useQuery({
        queryKey: computed(() => key(organizationId.value)),
        queryFn: async () => {
            if (!organizationId.value) {
                throw new Error('No current organization');
            }
            return { data: await fetchAll(organizationId.value) };
        },
        enabled: computed(() => !!organizationId.value),
        staleTime: 1000 * 30,
    });

    const items = computed<T[]>(() => query.data.value?.data ?? []);

    return { ...query, items };
}

export function useProjectsQuery() {
    const { apiClient } = useSolidtimeContext();
    const query = useOrganizationListQuery<Project>(queryKeys.projects, (organization) =>
        fetchAllPages((page) =>
            apiClient().getProjects({
                params: { organization },
                queries: { archived: 'all', page },
            })
        )
    );
    return { ...query, projects: query.items };
}

export function useTasksQuery() {
    const { apiClient } = useSolidtimeContext();
    const query = useOrganizationListQuery<Task>(queryKeys.tasks, (organization) =>
        fetchAllPages((page) =>
            apiClient().getTasks({
                params: { organization },
                queries: { done: 'all', page },
            })
        )
    );
    return { ...query, tasks: query.items };
}

export function useTagsQuery() {
    const { apiClient } = useSolidtimeContext();
    const query = useOrganizationListQuery<Tag>(queryKeys.tags, (organization) =>
        fetchAllPages((page) =>
            apiClient().getTags({
                params: { organization },
                queries: { page },
            })
        )
    );
    return { ...query, tags: query.items };
}

export function useClientsQuery() {
    const { apiClient } = useSolidtimeContext();
    const query = useOrganizationListQuery<Client>(queryKeys.clients, (organization) =>
        fetchAllPages((page) =>
            apiClient().getClients({
                params: { organization },
                queries: { archived: 'all', page },
            })
        )
    );
    return { ...query, clients: query.items };
}
