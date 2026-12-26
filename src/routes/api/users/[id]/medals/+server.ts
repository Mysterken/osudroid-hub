import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { uidSchema } from '#lib/validation/apiSchemas.ts';
import { toLocale } from '#lib/paraglide/runtime.js';
import { clientKey } from '#lib/services/analyticsUpload.ts';
import { datePlaycountMedals } from '#lib/services/medals/dating.ts';
import { queueFirstCheck } from '#lib/services/medals/firstCheck.ts';
import { getMedalView } from '#lib/services/medals/view.ts';

export const GET: RequestHandler = async ({ params, url, request, getClientAddress }) => {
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
	// Not awaited: it waits its turn in the background
	queueFirstCheck(uid, clientKey(getClientAddress, request.headers));
	return Response.json(getMedalView(uid, locale));
};
