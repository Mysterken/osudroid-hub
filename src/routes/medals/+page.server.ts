import * as v from 'valibot';
import type { PageServerLoad } from './$types';
import { uidSchema } from '#lib/validation/apiSchemas.ts';
import { getLocale } from '#lib/paraglide/runtime.js';
import { getMedalView } from '#lib/services/medals/view.ts';

export const load: PageServerLoad = ({ url }) => {
	const parsed = v.safeParse(uidSchema, url.searchParams.get('uid') ?? '');
	const uid = parsed.success ? Number(parsed.output) : null;
	return { uid, medals: getMedalView(uid, getLocale()) };
};
