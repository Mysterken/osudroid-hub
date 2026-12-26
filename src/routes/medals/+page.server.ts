import * as v from 'valibot';
import type { PageServerLoad } from './$types';
import { uidSchema } from '#lib/validation/apiSchemas.ts';
import { getLocale } from '#lib/paraglide/runtime.js';
import { clientKey } from '#lib/services/analyticsUpload.ts';
import { queueFirstCheck } from '#lib/services/medals/firstCheck.ts';
import { getMedalView } from '#lib/services/medals/view.ts';

export const load: PageServerLoad = ({ url, request, getClientAddress }) => {
	const parsed = v.safeParse(uidSchema, url.searchParams.get('uid') ?? '');
	const uid = parsed.success ? Number(parsed.output) : null;
	if (uid !== null) queueFirstCheck(uid, clientKey(getClientAddress, request.headers));
	return { uid, medals: getMedalView(uid, getLocale()) };
};
