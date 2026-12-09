import type { Handle } from '@sveltejs/kit/hooks';
import { paraglideMiddleware } from '#lib/paraglide/server.js';
import { flushHashCache } from '#lib/services/cache/hashToId.ts';

process.on('SIGTERM', async () => {
	await flushHashCache();
	process.exit(0);
});

process.on('SIGINT', async () => {
	await flushHashCache();
	process.exit(0);
});

// creating a handle to use the paraglide middleware
const paraglideHandle: Handle = ({ event, resolve }) =>
	paraglideMiddleware(event.request, ({ request: localizedRequest, locale }) => {
		return resolve(
			{ ...event, request: localizedRequest },
			{
				transformPageChunk: ({ html }) => {
					return html.replace('%lang%', locale);
				}
			}
		);
	});

export const handle: Handle = paraglideHandle;
