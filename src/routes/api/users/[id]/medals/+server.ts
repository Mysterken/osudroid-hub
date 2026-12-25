import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { uidSchema } from '#lib/validation/apiSchemas.ts';
import { toLocale } from '#lib/paraglide/runtime.js';
import { datePlaycountMedals } from '#lib/services/medals/dating.ts';
import { getMedalView } from '#lib/services/medals/view.ts';

export const GET: RequestHandler = async ({ params, url }) => {
	const parsed = v.safeParse(uidSchema, params.id);
	if (!parsed.success) {
		return Response.json(
			{ error: parsed.issues[0]?.message ?? 'Invalid user ID' },
			{ status: 400 }
		);
	}

	const locale = toLocale(url.searchParams.get('locale')) ?? 'en';
	const uid = Number(parsed.output);
	await datePlaycountMedals(uid);
	return Response.json(getMedalView(uid, locale));
};
