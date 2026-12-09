import * as v from 'valibot';
import type { RequestHandler } from './$types';
import { getUserProfile } from '#lib/services/userService.ts';
import { handleUserRequest } from '#lib/utils/errorHandler.ts';
import logger from '#lib/utils/logger.ts';
import { uidSchema } from '#lib/validation/apiSchemas.ts';

export const GET: RequestHandler = async ({ params }) => {
	const parsed = v.safeParse(uidSchema, params.id);
	if (!parsed.success) {
		return Response.json(
			{ error: parsed.issues[0]?.message ?? 'Invalid user ID' },
			{ status: 400 }
		);
	}

	logger.info(`👤 Fetching profile for user ID: ${parsed.output}`);
	return handleUserRequest(() => getUserProfile(parsed.output));
};
