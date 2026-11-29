type TokenProvider = () => Promise<string | null>;

let getToken: TokenProvider = async () => null;
let onUnauthorized = () => {};

export function configureApi(tokenProvider: TokenProvider, unauthorized: () => void) {
    getToken = tokenProvider;
    onUnauthorized = unauthorized;
}

export class ApiError extends Error {
    constructor(
        public status: number,
        public code: string,
        message: string,
        public details?: unknown,
    ) {
        super(message);
        this.name = 'ApiError';
    }
}

interface RequestOptions extends Omit<RequestInit, 'body'> {
    body?: unknown;
    anonymous?: boolean;
}

async function responseFor(path: string, options: RequestOptions = {}) {
    const { body, anonymous, ...init } = options;
    const headers = new Headers(init.headers);
    const token = anonymous ? null : await getToken();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    if (body !== undefined && !(body instanceof FormData))
        headers.set('Content-Type', 'application/json');

    let response: Response;
    try {
        response = await fetch(`/api${path}`, {
            ...init,
            headers,
            cache: 'no-store',
            body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
        });
    } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') throw error;
        throw new ApiError(
            0,
            'NETWORK_ERROR',
            'The server could not be reached. Check the connection before trying again.'
        );
    }
    if (!response.ok) {
        const result = await response.json().catch(() => null);
        if (response.status === 401 && !anonymous) onUnauthorized();
        throw new ApiError(
            response.status,
            result?.error?.code ?? 'REQUEST_FAILED',
            result?.error?.message ?? 'This request could not be completed. Try again.',
            result?.error?.details,
        );
    }
    return response;
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const response = await responseFor(path, options);
    return response.status === 204 ? (undefined as T) : (response.json() as Promise<T>);
}

export async function photoBlob(
    path: string,
    anonymous = false,
    signal?: AbortSignal,
): Promise<Blob> {
    const response = await responseFor(path, { anonymous, signal });
    return response.blob();
}

export function errorMessage(error: unknown) {
    return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}