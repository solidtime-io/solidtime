import axios, {
    type AxiosInstance,
    type AxiosRequestConfig,
    type CreateAxiosDefaults,
} from 'axios';
import * as endpoints from './generated/endpoints';
import { operations } from './generated/operations';
import type { ApiRequestOptions } from './mutator';

type Endpoints = typeof endpoints;
type Operations = typeof operations;

/** Operation ids of the API, e.g. `getTimeEntries` */
export type ApiAlias = keyof Operations;

type ArgKind = 'path' | 'body' | 'query';

/** Marks an argument the operation does not have */
interface Absent {
    readonly __absent: true;
}

type IndexOf<T extends readonly unknown[], V, Seen extends unknown[] = []> = T extends readonly [
    infer Head,
    ...infer Rest,
]
    ? Head extends V
        ? Seen['length']
        : IndexOf<Rest, V, [...Seen, Head]>
    : never;

type ArgOf<K extends ApiAlias, Kind extends ArgKind> =
    IndexOf<Operations[K]['args'], Kind> extends infer I extends number
        ? [I] extends [never]
            ? Absent
            : Parameters<Endpoints[K]>[I]
        : Absent;

/** Response body of an operation */
export type ApiResponse<K extends ApiAlias> = Awaited<ReturnType<Endpoints[K]>>;

/** Request body of an operation */
export type ApiBody<K extends ApiAlias> =
    ArgOf<K, 'body'> extends Absent ? undefined : NonNullable<ArgOf<K, 'body'>>;

/** Query params of an operation */
export type ApiQueries<K extends ApiAlias> =
    ArgOf<K, 'query'> extends Absent ? never : NonNullable<ArgOf<K, 'query'>>;

/** Path params of an operation */
export type ApiPathParams<K extends ApiAlias> =
    ArgOf<K, 'path'> extends Absent ? never : ArgOf<K, 'path'>;

type ParamsConfig<K extends ApiAlias> =
    ArgOf<K, 'path'> extends Absent ? { params?: never } : { params: ArgOf<K, 'path'> };

type QueriesConfig<K extends ApiAlias> =
    ArgOf<K, 'query'> extends Absent
        ? { queries?: never }
        : undefined extends ArgOf<K, 'query'>
          ? { queries?: ApiQueries<K> }
          : { queries: ApiQueries<K> };

/** Request options of an operation, same shape as with Zodios */
export type ApiRequestConfig<K extends ApiAlias> = Omit<
    AxiosRequestConfig,
    'url' | 'method' | 'baseURL' | 'params' | 'data'
> &
    ParamsConfig<K> &
    QueriesConfig<K>;

type ConfigArgs<K extends ApiAlias> = [ArgOf<K, 'path'>] extends [Absent]
    ? QueriesConfig<K> extends { queries: unknown }
        ? [config: ApiRequestConfig<K>]
        : [config?: ApiRequestConfig<K>]
    : [config: ApiRequestConfig<K>];

type BodyArgs<K extends ApiAlias> =
    ConfigArgs<K> extends [unknown]
        ? [body: ApiBody<K>]
        : ArgOf<K, 'body'> extends Absent
          ? [body?: undefined]
          : undefined extends ArgOf<K, 'body'>
            ? [body?: ApiBody<K>]
            : [body: ApiBody<K>];

/** `api.getX(config)` for GET, `api.createX(body, config)` for all other methods */
export type ApiOperation<K extends ApiAlias> = Operations[K]['method'] extends 'get'
    ? (...args: ConfigArgs<K>) => Promise<ApiResponse<K>>
    : (...args: [...BodyArgs<K>, ...ConfigArgs<K>]) => Promise<ApiResponse<K>>;

export type ApiClient = { [K in ApiAlias]: ApiOperation<K> } & {
    /** The axios instance all requests of this client go through */
    readonly axios: AxiosInstance;
};

export interface ApiClientOptions {
    /** Uses this instance instead of creating a new one */
    axiosInstance?: AxiosInstance;
    /** Config for the newly created axios instance */
    axiosConfig?: CreateAxiosDefaults;
    /** Ignored, responses are not validated. Kept for compatibility with the Zodios client */
    validate?: unknown;
}

type AnyOperation = (...args: unknown[]) => Promise<unknown>;
type AnyConfig = ApiRequestOptions & { params?: unknown; queries?: unknown };

/**
 * Creates a client with one method per operation, called like the former
 * Zodios client: `client.getProjects({ params: { organization } })`.
 */
export function createApiClient(baseUrl: string, options: ApiClientOptions = {}): ApiClient {
    const axiosInstance =
        options.axiosInstance ??
        axios.create({ paramsSerializer: { indexes: false }, ...options.axiosConfig });
    axiosInstance.defaults.baseURL = baseUrl;

    const client: Record<string, unknown> = { axios: axiosInstance };
    for (const [alias, operation] of Object.entries(operations)) {
        const request = endpoints[alias as ApiAlias] as AnyOperation;
        client[alias] = (...callArgs: unknown[]) => {
            const [body, config = {}] = (
                operation.method === 'get' ? [undefined, callArgs[0]] : callArgs
            ) as [unknown, AnyConfig | undefined];
            const { params, queries, ...axiosConfig } = config;
            const args = operation.args.map((kind) =>
                kind === 'path' ? params : kind === 'body' ? body : queries
            );
            return request(...args, { ...axiosConfig, axiosInstance });
        };
    }
    return client as ApiClient;
}
