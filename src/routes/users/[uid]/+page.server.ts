import type { PageServerLoad } from './$types';
import { getRequestEvent } from '$app/server';
import { isCrawler } from '#lib/crawler/isCrawler.ts';
import { getUserProfile } from '#lib/services/userService.ts';
import { error } from '@sveltejs/kit';
import { ApiError, NotFoundError, ScraperError } from '#lib/services/errors/userErrors.ts';
import logger from '#lib/utils/logger.ts';

export const load: PageServerLoad = async ({ params }) => {
	const { request } = getRequestEvent();

	// fetch user data directly from the API if the request is from a crawler
	if (isCrawler(request)) {
		try {
			const user = await getUserProfile(params.uid);

			return { user };
		} catch (err) {
			if (err instanceof NotFoundError) {
				return { user: null };
			}

			if (err instanceof ApiError || err instanceof ScraperError) {
				logger.error({ err }, '❌ External data source error in crawler request');
				error(502, 'External data source failed');
			}

			logger.error({ err }, '❌ Unexpected error in user route');
			error(500, 'Internal server error');
		}
	}

	return { user: null };
};
