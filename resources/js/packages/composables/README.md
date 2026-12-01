# @solidtime/composables

Vue composables shared by the solidtime web app, the desktop app and the browser extension: time entry mutations, the timer, organization lists and the authenticated API client.

Each app keeps its own login flow and decides where the API client and the selected organization come from, by installing the plugin:

```ts
import { SolidtimeComposables, withAuthentication } from '@solidtime/composables';
import { createApiClient } from '@solidtime/api';

const client = withAuthentication(createApiClient(endpoint + '/api', { validate: 'none' }), {
    getAccessToken: () => accessToken.value,
    canRefresh: () => !!refreshToken.value,
    refreshAccessToken,
});

app.use(SolidtimeComposables, {
    apiClient: () => client,
    currentOrganizationId,
    currentMembershipId,
    selectOrganization: (organizationId) => { /* switch the membership */ },
});
```

Requires `@tanstack/vue-query` to be installed in the app.

## What belongs here

Logic that more than one app needs and that does not render anything. Components belong in `@solidtime/ui`, the generated API client and types in `@solidtime/api`.
