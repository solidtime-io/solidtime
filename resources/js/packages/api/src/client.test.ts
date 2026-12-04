import { describe, expect, it } from 'vitest';
import { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios';
import { createApiClient } from './client';

function setup(status = 200, data: unknown = { data: [] }) {
    const requests: InternalAxiosRequestConfig[] = [];
    const client = createApiClient('https://example.test/api');
    client.axios.defaults.adapter = ((config) => {
        requests.push(config);
        const response = { data, status, statusText: '', headers: {}, config };
        if (status >= 400) {
            return Promise.reject(
                new AxiosError('Request failed', 'ERR_BAD_RESPONSE', config, null, response)
            );
        }
        return Promise.resolve(response);
    }) as AxiosAdapter;
    const url = (index = 0) => client.axios.getUri(requests[index]);
    return { client, requests, url };
}

describe('createApiClient', () => {
    it('fills path params and serializes array queries the Laravel way', async () => {
        const { client, url } = setup();
        await client.getTimeEntries({
            params: { organization: 'org-1' },
            queries: { project_ids: ['a', 'b'], limit: 5 },
        });
        expect(decodeURIComponent(url())).toBe(
            'https://example.test/api/v1/organizations/org-1/time-entries?project_ids[]=a&project_ids[]=b&limit=5'
        );
    });

    it('sends the body and resolves to the response body', async () => {
        const { client, requests } = setup(200, { data: { id: 'tag-1' } });
        const response = await client.createTag(
            { name: 'Tag' },
            { params: { organization: 'org-1' } }
        );
        expect(response).toEqual({ data: { id: 'tag-1' } });
        expect(requests[0]?.method).toBe('post');
        expect(JSON.parse(requests[0]?.data)).toEqual({ name: 'Tag' });
    });

    it('sends the password confirmation of deletions in the body', async () => {
        const { client, requests, url } = setup();
        await client.deleteUser({ password: 'secret' }, { params: { user: 'user-1' } });
        expect(url()).toBe('https://example.test/api/v1/users/user-1');
        expect(requests[0]?.method).toBe('delete');
        expect(JSON.parse(requests[0]?.data)).toEqual({ password: 'secret' });
    });

    it('passes custom headers along', async () => {
        const { client, requests } = setup();
        await client.getPublicReport({ headers: { 'X-Api-Key': 'shared-secret' } });
        expect(requests[0]?.headers['X-Api-Key']).toBe('shared-secret');
    });

    it('rejects with the unchanged axios error', async () => {
        const { client } = setup(422, { message: 'Invalid' });
        const error = await client.getMe().catch((error: unknown) => error);
        expect(error).toBeInstanceOf(AxiosError);
        expect((error as AxiosError).response?.data).toEqual({ message: 'Invalid' });
    });
});
