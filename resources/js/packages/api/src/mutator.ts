import axios, { type AxiosInstance, type AxiosRequestConfig } from 'axios';

/**
 * Axios instance used by the generated functions and the default `api` client.
 * Arrays in query params are serialized as `ids[]=a&ids[]=b`, as Laravel expects.
 */
export const apiAxios: AxiosInstance = axios.create({
    baseURL: '/api',
    paramsSerializer: { indexes: false },
});

export type ApiRequestOptions = AxiosRequestConfig & {
    /** Sends the request through this instance instead of the default one */
    axiosInstance?: AxiosInstance;
};

/**
 * Orval mutator: sends the request and resolves to the response body. Errors
 * are the unchanged `AxiosError`s, so `error.response` keeps working.
 */
export async function apiRequest<T>(
    config: AxiosRequestConfig,
    options?: ApiRequestOptions
): Promise<T> {
    const { axiosInstance = apiAxios, ...overrides } = options ?? {};
    const response = await axiosInstance.request<T>({
        ...config,
        ...overrides,
        headers: { ...config.headers, ...overrides.headers },
    });
    return response.data;
}
