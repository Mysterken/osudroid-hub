import { defineEnvVars } from '@sveltejs/kit/env';
import * as v from 'valibot';

export const variables = defineEnvVars({
	OSU_CLIENT_ID: {
		description: 'OAuth client ID for the osu! v2 API',
		schema: v.optional(v.string(), '')
	},
	OSU_CLIENT_SECRET: {
		description: 'OAuth client secret for the osu! v2 API',
		schema: v.optional(v.string(), '')
	}
});
