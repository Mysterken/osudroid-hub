import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { optionalUsernameQuerySchema, uidSchema } from '#lib/validation/apiSchemas.ts';
import { toLocale } from '#lib/paraglide/runtime.js';
import { getPlayerBadges } from '#lib/services/badgeService.ts';

export const GET: RequestHandler = ({ params, url }) => {
	const uidParsed = v.safeParse(uidSchema, params.id);
	if (!uidParsed.success) {
		return Response.json(
			{ error: uidParsed.issues[0]?.message ?? 'Invalid user ID' },
			{ status: 400 }
		);
	}

	const queryParsed = v.safeParse(optionalUsernameQuerySchema, {
		username: url.searchParams.get('username') ?? undefined
	});
	if (!queryParsed.success) {
		return Response.json(
			{ error: queryParsed.issues[0]?.message ?? 'Invalid username query' },
			{ status: 400 }
		);
	}

	const uid = Number(uidParsed.output);
	return Response.json({
		badges: getPlayerBadges(
			uid,
			queryParsed.output.username,
			undefined,
			toLocale(url.searchParams.get('locale'))
		)
	});
};
