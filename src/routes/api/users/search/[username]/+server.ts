import type { RequestHandler } from './$types';
import { searchUserByUsername } from '#lib/services/userService.ts';
import { handleUserRequest } from '#lib/utils/errorHandler.ts';
import logger from '#lib/utils/logger.ts';

export const GET: RequestHandler = async ({ params }) => {
	logger.info(`🔍 Searching for user with username: ${params.username}`);
	return handleUserRequest(() => searchUserByUsername(params.username));
};
