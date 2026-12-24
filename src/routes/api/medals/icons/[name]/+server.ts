import fs from 'node:fs';
import type { RequestHandler } from './$types';
import { resolveIconPath } from '#lib/services/medals/definitions.ts';

export const GET: RequestHandler = ({ params }) => {
	const file = resolveIconPath(params.name);
	if (!file) return Response.json({ error: 'Icon not found' }, { status: 404 });

	return new Response(fs.readFileSync(file, 'utf-8'), {
		headers: {
			'Content-Type': 'image/svg+xml',
			// An SVG opened directly is a document: keep any script in it from running
			'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
			'X-Content-Type-Options': 'nosniff',
			'Cache-Control': 'public, max-age=300'
		}
	});
};
