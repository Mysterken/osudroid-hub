import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpError, httpGetJson, httpGetText, httpPostForm, isHttpError } from './httpClient.ts';

describe('httpClient', () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('serializes query params (omitting undefined) and parses JSON in httpGetJson', async () => {
		const fetchMock = vi
			.spyOn(globalThis, 'fetch')
			.mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));

		const data = await httpGetJson<{ ok: boolean }>('https://example.com/items', {
			params: { page: 2, filter: 'pp', skipped: undefined },
			headers: { Accept: 'application/json' },
			timeoutMs: 2500
		});

		expect(data).toEqual({ ok: true });
		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [calledUrl, init] = fetchMock.mock.calls[0];
		expect(calledUrl).toBe('https://example.com/items?page=2&filter=pp');
		expect(init?.method).toBe('GET');
		expect(init?.signal).toBeInstanceOf(AbortSignal);
	});

	it('returns raw text in httpGetText', async () => {
		vi.spyOn(globalThis, 'fetch').mockResolvedValue(
			new Response('<html>hello</html>', { status: 200 })
		);

		const text = await httpGetText('https://example.com/profile.php', { params: { uid: '42' } });
		expect(text).toBe('<html>hello</html>');
	});

	it('sends URL-encoded form body and defaults Content-Type in httpPostForm', async () => {
		const fetchMock = vi
			.spyOn(globalThis, 'fetch')
			.mockResolvedValue(new Response(JSON.stringify({ access_token: 'abc' }), { status: 200 }));

		const body = new URLSearchParams({ grant_type: 'client_credentials' });
		const res = await httpPostForm<{ access_token: string }>('https://example.com/oauth', body);

		expect(res).toEqual({ access_token: 'abc' });
		const [, init] = fetchMock.mock.calls[0];
		expect(init?.method).toBe('POST');
		expect(init?.body).toBe('grant_type=client_credentials');
		expect(new Headers(init?.headers).get('Content-Type')).toBe(
			'application/x-www-form-urlencoded'
		);
	});

	it('throws HttpError with parsed JSON body on non-2xx responses', async () => {
		vi.spyOn(globalThis, 'fetch').mockResolvedValue(
			new Response(JSON.stringify({ message: 'Not Found' }), {
				status: 404,
				statusText: 'Not Found'
			})
		);

		try {
			await httpGetJson('https://example.com/missing');
			expect.unreachable('Expected HttpError to be thrown');
		} catch (error) {
			expect(isHttpError(error)).toBe(true);
			const httpErr = error as HttpError;
			expect(httpErr.status).toBe(404);
			expect(httpErr.statusText).toBe('Not Found');
			expect(httpErr.body).toEqual({ message: 'Not Found' });
		}
	});

	it('throws HttpError with text body when error response is non-JSON', async () => {
		vi.spyOn(globalThis, 'fetch').mockResolvedValue(
			new Response('Bad Gateway', { status: 502, statusText: 'Bad Gateway' })
		);

		await expect(httpGetText('https://example.com/down')).rejects.toMatchObject({
			name: 'HttpError',
			status: 502,
			body: 'Bad Gateway'
		});
	});
});
