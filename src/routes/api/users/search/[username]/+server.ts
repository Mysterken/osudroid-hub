import * as v from 'valibot';
import type { RequestHandler } from './$types';
import { searchUserByUsername } from '#lib/services/userService.ts';
import { handleUserRequest } from '#lib/utils/errorHandler.ts';
import logger from '#lib/utils/logger.ts';
import { usernameSchema } from '#lib/validation/apiSchemas.ts';

export const GET: RequestHandler = async ({ params }) => {
	const parsed = v.safeParse(usernameSchema, params.username);
	if (!parsed.success) {
		return Response.json(
			{ error: parsed.issues[0]?.message ?? 'Invalid username' },
			{ status: 400 }
		);
	}

	logger.info(`🔍 Searching for user with username: ${parsed.output}`);
	return handleUserRequest(() => searchUserByUsername(parsed.output));
};
