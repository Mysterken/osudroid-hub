import { defineEnvVars } from '@sveltejs/kit/env';

export const variables = defineEnvVars({
	OSU_CLIENT_ID: { static: true },
	OSU_CLIENT_SECRET: { static: true }
});
