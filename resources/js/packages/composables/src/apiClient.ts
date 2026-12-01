import type { AxiosError, InternalAxiosRequestConfig } from 'axios';
import type { SolidtimeApiClient } from './context';

export interface AuthenticationOptions {
    /** The current access token, read on every request */
    getAccessToken: () => string | null | undefined;
    /** Whether a refresh is possible, e.g. false for personal API tokens */
    canRefresh: () => boolean;
    /** Refreshes the tokens; must reject when the refresh failed */
    refreshAccessToken: () => Promise<void>;
    /** Request timeout in milliseconds, defaults to 30 seconds */
    timeout?: number;
}

type RetriableRequestConfig = InternalAxiosRequestConfig & { _retry?: boolean };

/**
 * Adds bearer authentication to an API client: the token is read on every
 * request, and a 401 triggers one token refresh and retry when the app can
 * refresh.
 */
export function withAuthentication<T extends SolidtimeApiClient>(
    client: T,
    options: AuthenticationOptions
): T {
    const axiosInstance = client.axios;

    // A request that never settles would jam the serialized time entry
    // mutation queue forever
    axiosInstance.defaults.timeout = options.timeout ?? 30000;

    axiosInstance.interceptors.request.use((config) => {
        const token = options.getAccessToken();
        if (token) {
            config.headers.Authorization = `Bearer ${token}`;
        }
        return config;
    });

    axiosInstance.interceptors.response.use(
        (response) => response,
        async (error: AxiosError) => {
            const originalRequest = error.config as RetriableRequestConfig | undefined;

            if (
                error.response?.status === 401 &&
                originalRequest &&
                !originalRequest._retry &&
                options.canRefresh()
            ) {
                originalRequest._retry = true;
                await options.refreshAccessToken();
                originalRequest.headers.Authorization = `Bearer ${options.getAccessToken()}`;
                return axiosInstance.request(originalRequest);
            }

            return Promise.reject(error);
        }
    );

    return client;
}
