import { inject, type App, type InjectionKey, type MaybeRefOrGetter } from 'vue';
import type { createApiClient } from '@/packages/api/src';

export type SolidtimeApiClient = ReturnType<typeof createApiClient>;

/**
 * App specific wiring the composables depend on. Each app decides where the
 * API client, the selected organization and the membership come from (the web
 * app from the session, desktop and the browser extension from the stored
 * membership).
 */
export interface SolidtimeComposablesOptions {
    /** Returns the API client to use, read on every request */
    apiClient: () => SolidtimeApiClient;
    /** The id of the organization the user is currently working in */
    currentOrganizationId: MaybeRefOrGetter<string | null | undefined>;
    /** The id of the current user's membership in that organization */
    currentMembershipId: MaybeRefOrGetter<string | null | undefined>;
    /**
     * Switches to the given organization. Called when the user stops a timer
     * that runs in another organization than the current one.
     */
    selectOrganization?: (organizationId: string) => void;
}

export const solidtimeComposablesKey: InjectionKey<SolidtimeComposablesOptions> =
    Symbol('solidtime-composables');

/**
 * Vue plugin that provides the app wiring to all composables of this package.
 *
 * @example
 * app.use(SolidtimeComposables, {
 *     apiClient: () => client,
 *     currentOrganizationId,
 *     currentMembershipId,
 * });
 */
export const SolidtimeComposables = {
    install(app: App, options: SolidtimeComposablesOptions) {
        app.provide(solidtimeComposablesKey, options);
    },
};

export function useSolidtimeContext(): SolidtimeComposablesOptions {
    const context = inject(solidtimeComposablesKey, null);
    if (!context) {
        throw new Error(
            'useSolidtimeContext: install the SolidtimeComposables plugin before using solidtime composables'
        );
    }
    return context;
}
