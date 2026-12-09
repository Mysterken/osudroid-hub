import { ApiError, NotFoundError, ScraperError } from '#lib/services/errors/userErrors.ts';
import logger from '#lib/utils/logger.ts';

export async function handleUserRequest<T>(handler: () => Promise<T>): Promise<Response> {
	try {
		const result = await handler();
		return Response.json(result);
	} catch (error) {
		if (error instanceof NotFoundError) {
			return Response.json({ error: error.message }, { status: 404 });
		}

		if (error instanceof ApiError || error instanceof ScraperError) {
			logger.error({ error }, '❌ External data source error');
			return Response.json({ error: 'External data source failed' }, { status: 502 });
		}

		logger.error({ error }, '❌ Unexpected error in user route');
		return Response.json({ error: 'Internal server error' }, { status: 500 });
	}
}

export async function handleLeaderboardRequest<T>(handler: () => Promise<T>): Promise<Response> {
	try {
		const result = await handler();
		return Response.json(result);
	} catch (error) {
		if (error instanceof NotFoundError) {
			return Response.json({ error: error.message }, { status: 404 });
		}

		logger.error({ error }, '❌ Unexpected error in leaderboard route');
		return Response.json({ error: 'Internal server error' }, { status: 500 });
	}
}
