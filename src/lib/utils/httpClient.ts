import { noteUpstreamRequest, noteUpstreamResponse } from './upstreamBudget.ts';

export const DEFAULT_TIMEOUT_MS = 15_000;

export type QueryParams = Record<string, string | number | boolean | undefined>;

export interface HttpRequestOptions {
	headers?: HeadersInit;
	params?: QueryParams;
	timeoutMs?: number;
}

/**
 * Error thrown when an upstream HTTP request returns a non-2xx status code.
 */
export class HttpError extends Error {
	readonly status: number;
	readonly statusText: string;
	readonly url: string;
	readonly body?: unknown;

	constructor(status: number, statusText: string, url: string, body?: unknown) {
		super(`HTTP ${status} ${statusText} for ${url}`);
		this.name = 'HttpError';
		this.status = status;
		this.statusText = statusText;
		this.url = url;
		this.body = body;
	}
}

/**
 * Type guard for {@link HttpError}.
 */
export function isHttpError(error: unknown): error is HttpError {
	return error instanceof HttpError;
}

function buildUrl(url: string, params?: QueryParams): string {
	if (!params) return url;

	const target = new URL(url);
	for (const [key, value] of Object.entries(params)) {
		if (value !== undefined) {
			target.searchParams.set(key, String(value));
		}
	}
	return target.toString();
}

async function readErrorBody(response: Response): Promise<unknown> {
	const text = await response.text().catch(() => '');
	if (!text) return undefined;

	try {
		return JSON.parse(text);
	} catch {
		return text;
	}
}

async function executeRequest(
	url: string,
	init: RequestInit,
	options?: HttpRequestOptions
): Promise<Response> {
	const targetUrl = buildUrl(url, options?.params);
	const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;

	const limited = targetUrl.startsWith('https://new.osudroid.moe/');
	if (limited) noteUpstreamRequest();

	const response = await fetch(targetUrl, {
		...init,
		headers: options?.headers,
		signal: AbortSignal.timeout(timeoutMs)
	});
	if (limited) noteUpstreamResponse(response);

	if (!response.ok) {
		const body = await readErrorBody(response);
		throw new HttpError(response.status, response.statusText, targetUrl, body);
	}

	return response;
}

/**
 * Perform an HTTP GET request and parse the response body as JSON.
 */
export async function httpGetJson<T>(url: string, options?: HttpRequestOptions): Promise<T> {
	const response = await executeRequest(url, { method: 'GET' }, options);
	return (await response.json()) as T;
}

/**
 * Perform an HTTP GET request and return the response body as text.
 */
export async function httpGetText(url: string, options?: HttpRequestOptions): Promise<string> {
	const response = await executeRequest(url, { method: 'GET' }, options);
	return await response.text();
}

/**
 * Perform an HTTP GET request and return the raw response body as a Buffer along with its Content-Type.
 */
export async function httpGetBuffer(
	url: string,
	options?: HttpRequestOptions
): Promise<{ buffer: Buffer; contentType: string }> {
	const response = await executeRequest(url, { method: 'GET' }, options);
	const arrayBuffer = await response.arrayBuffer();
	return {
		buffer: Buffer.from(arrayBuffer),
		contentType: response.headers.get('content-type') ?? 'application/octet-stream'
	};
}

/**
 * Perform an HTTP POST request with a URL-encoded form body and parse the JSON response.
 */
export async function httpPostForm<T>(
	url: string,
	body: URLSearchParams,
	options?: Omit<HttpRequestOptions, 'params'>
): Promise<T> {
	const headers = new Headers(options?.headers);
	if (!headers.has('Content-Type')) {
		headers.set('Content-Type', 'application/x-www-form-urlencoded');
	}

	const response = await executeRequest(
		url,
		{ method: 'POST', body: body.toString() },
		{ ...options, headers }
	);
	return (await response.json()) as T;
}
