import { describe, expect, it } from 'vitest';
import type { Tournament, TournamentSummary } from '#lib/models/tournament.ts';
import { buildTournamentArchiveSeo, buildTournamentDetailSeo } from './tournamentSeo.ts';

const sampleTournament: Tournament = {
	slug: 'oddt-17',
	name: 'osu!droid 17th Discord Tournament',
	shortName: 'ODDT 17',
	edition: 17,
	year: 2025,
	startDate: '2025-08-22',
	endDate: '2025-10-12',
	format: '1v1',
	status: 'completed',
	links: {},
	staff: [],
	qualifiers: [],
	teamQualifiers: [],
	bannerUrl: 'https://assets.ppy.sh/beatmaps/100/covers/cover@2x.jpg',
	standings: [
		{ placement: '1st', placementRank: 1, players: [{ uid: 406407, username: 'Asore' }] }
	],
	mappools: [
		{
			round: 'Grand Finals',
			maps: [{ slot: 'TB', title: 'Test Song' }]
		}
	],
	matches: [
		{
			id: 'GF-1',
			round: 'Grand Finals',
			bracket: 'grand_finals',
			teamA: 'Asore',
			teamB: 'yeahbennou',
			scoreA: 7,
			scoreB: 5,
			maps: [{ slot: 'TB', scoreA: 1000000, scoreB: 900000, winner: 'A' }]
		}
	]
};

describe('tournamentSeo', () => {
	it('builds archive SEO with dynamic counts, canonical URL, and CollectionPage JSON-LD', () => {
		const summaries: TournamentSummary[] = [
			{
				slug: 'oddt-17',
				name: 'osu!droid 17th Discord Tournament',
				shortName: 'ODDT 17',
				edition: 17,
				year: 2025,
				startDate: '2025-08-22',
				endDate: '2025-10-12',
				format: '1v1',
				status: 'completed',
				bannerUrl: 'https://assets.ppy.sh/beatmaps/100/covers/cover@2x.jpg',
				links: {},
				participantCount: 1,
				mappoolCount: 1,
				matchCount: 1,
				staffCount: 0,
				hasQualifiers: false,
				hasBracket: true,
				podium: []
			}
		];

		const seo = buildTournamentArchiveSeo(summaries, 'https://odp.mysterken.com');
		expect(seo.title).toBe('Tournaments Archive - osu!droid Hub');
		expect(seo.canonicalUrl).toBe('https://odp.mysterken.com/tournaments');
		expect(seo.description).toContain('1 osu!droid Discord Tournaments');
		expect(seo.jsonLd).toContain('"@type":"CollectionPage"');
	});

	it('builds tournament detail and match-specific SEO metadata', () => {
		const tourneySeo = buildTournamentDetailSeo(sampleTournament, 'https://odp.mysterken.com');
		expect(tourneySeo.title).toBe('osu!droid 17th Discord Tournament (ODDT 17) - osu!droid Hub');
		expect(tourneySeo.description).toContain('Champion: Asore.');
		expect(tourneySeo.canonicalUrl).toBe('https://odp.mysterken.com/tournaments/oddt-17');
		expect(tourneySeo.jsonLd).toContain('"@type":"SportsEvent"');

		const matchSeo = buildTournamentDetailSeo(
			sampleTournament,
			'https://odp.mysterken.com',
			sampleTournament.matches![0]
		);
		expect(matchSeo.title).toBe('GF-1: Asore 7–5 yeahbennou — ODDT 17 - osu!droid Hub');
		expect(matchSeo.description).toContain('across 1 map.');
		expect(matchSeo.canonicalUrl).toBe('https://odp.mysterken.com/tournaments/oddt-17?match=GF-1');
		expect(matchSeo.imageUrl).toMatch(
			/^https:\/\/odp\.mysterken\.com\/api\/og\/tournaments\/oddt-17\?match=GF-1&v=[a-f0-9]{10}$/
		);
		expect(matchSeo.imageWidth).toBe(1200);
		expect(matchSeo.imageHeight).toBe(630);

		const updatedSeo = buildTournamentDetailSeo(sampleTournament, 'https://odp.mysterken.com', {
			...sampleTournament.matches![0],
			scoreA: 8
		});
		expect(updatedSeo.imageUrl).not.toBe(matchSeo.imageUrl);
	});

	it('describes a score ranking by its field, without matches', () => {
		const seo = buildTournamentDetailSeo(
			{
				...sampleTournament,
				slug: 'ladder',
				format: 'ranking',
				matches: [],
				participantCount: 57,
				ranking: [{ rank: 1, username: 'Asore', score: 8.5 }]
			},
			'https://odp.mysterken.com'
		);
		expect(seo.description).toContain('57 participants, 1 mappool maps. Ranking of the top 1.');
		expect(seo.description).not.toMatch(/match/i);
	});

	it('leaves an unknown player count out instead of saying zero', () => {
		const seo = buildTournamentDetailSeo(
			{ ...sampleTournament, format: '2v2', standings: [], matches: [] },
			'https://odp.mysterken.com'
		);
		expect(seo.description).toContain('1 mappool maps');
		expect(seo.description).not.toContain('participants');
	});
});
