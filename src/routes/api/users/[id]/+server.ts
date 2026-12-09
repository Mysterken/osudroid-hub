import type { RequestHandler } from './$types';
import { getUserProfile } from '#lib/services/userService.ts';
import { handleUserRequest } from '#lib/utils/errorHandler.ts';
import logger from '#lib/utils/logger.ts';

export const GET: RequestHandler = async ({ params }) => {
	logger.info(`👤 Fetching profile for user ID: ${params.id}`);
	return handleUserRequest(() => getUserProfile(params.id));
};
