import type { RequestHandler } from './$types';
import { listTournaments } from '#lib/services/tournamentService.ts';

function escapeXml(str: string): string {
	return str
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&apos;');
}

interface SitemapUrl {
	loc: string;
	lastmod?: string;
	changefreq: string;
	priority: string;
}

export const GET: RequestHandler = ({ url }) => {
	const origin = url.origin;
	const { tournaments } = listTournaments();

	const staticUrls: SitemapUrl[] = [
		{ loc: `${origin}/`, changefreq: 'daily', priority: '1.0' },
		{ loc: `${origin}/leaderboard`, changefreq: 'hourly', priority: '0.9' },
		{ loc: `${origin}/tournaments`, changefreq: 'weekly', priority: '0.9' },
		{ loc: `${origin}/medals`, changefreq: 'weekly', priority: '0.7' },
		{ loc: `${origin}/changelog`, changefreq: 'monthly', priority: '0.5' }
	];

	const tournamentUrls: SitemapUrl[] = tournaments.map((t) => ({
		loc: `${origin}/tournaments/${encodeURIComponent(t.slug)}`,
		lastmod: t.endDate ?? t.startDate,
		changefreq: t.status === 'upcoming' || t.status === 'ongoing' ? 'daily' : 'monthly',
		priority: '0.8'
	}));

	const entries = [...staticUrls, ...tournamentUrls]
		.map((entry) => {
			const lastmodTag = entry.lastmod ? `<lastmod>${escapeXml(entry.lastmod)}</lastmod>` : '';
			return `\t<url>\n\t\t<loc>${escapeXml(entry.loc)}</loc>\n${lastmodTag ? `\t\t${lastmodTag}\n` : ''}\t\t<changefreq>${entry.changefreq}</changefreq>\n\t\t<priority>${entry.priority}</priority>\n\t</url>`;
		})
		.join('\n');

	const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`;

	return new Response(xml, {
		headers: {
			'Content-Type': 'application/xml; charset=utf-8',
			'Cache-Control': 'public, max-age=300'
		}
	});
};
