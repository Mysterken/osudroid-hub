import { describe, expect, it } from 'vitest';
import type { Tournament } from '#lib/models/tournament.ts';
import { buildTournamentSearch, parseTournamentUrl, roundSlug } from './tournamentUrl.ts';

const tournament = {
	slug: 'cup',
	standings: [],
	matches: [{ id: 'GF-1', round: 'Grand Finals' }],
	mappools: [{ round: 'Round of 32', maps: [] }],
	qualifiers: [{ rank: 1, username: 'A' }],
	teamQualifiers: [{ rank: 1, username: 'T' }],
	staff: [{ role: 'Referee', players: [] }]
} as unknown as Tournament;

const parse = (search: string, hash = '', t = tournament) =>
	parseTournamentUrl(t, new URLSearchParams(search), hash);

const ranked = {
	slug: 'ladder',
	standings: [{ placement: '1st', placementRank: 1, players: [{ username: 'A' }] }],
	ranking: [{ rank: 1, username: 'A', score: 8.5 }],
	mappools: [{ round: 'Beginner', maps: [] }]
} as unknown as Tournament;

describe('score ranking URLs', () => {
	it('opens on the ranking, which takes the place of the standings', () => {
		expect(parse('', '', ranked).tab).toBe('ranking');
		expect(parse('tab=ranking', '', ranked).tab).toBe('ranking');
		expect(parse('tab=standings', '', ranked).tab).toBe('ranking');
		expect(parse('tab=matches', '', ranked).tab).toBe('ranking');
		expect(parse('tab=mappools', '', ranked).tab).toBe('mappools');
	});

	it('highlights a player linked with a standings or ranking fragment', () => {
		for (const hash of ['#standings=A', '#player=A', '#ranking=A']) {
			expect(parse('', hash, ranked)).toMatchObject({ tab: 'ranking', highlight: 'a' });
		}
	});

	it('does not offer a ranking to a tournament without one', () => {
		expect(parse('tab=ranking').tab).toBe('standings');
	});

	it('does not write the first tab to the URL', () => {
		expect(buildTournamentSearch(new URLSearchParams(), { tab: 'ranking' })).toBe('');
	});
});

describe('parseTournamentUrl', () => {
	it('defaults to standings with nothing selected', () => {
		expect(parse('')).toEqual({
			tab: 'standings',
			match: null,
			matchesView: 'bracket',
			qualifiersView: 'individual',
			round: null,
			highlight: null
		});
	});

	it.each(['standings', 'matches', 'mappools', 'qualifiers', 'staff'])('opens ?tab=%s', (tab) => {
		expect(parse(`tab=${tab}`).tab).toBe(tab);
		expect(parse(`tab=${tab.toUpperCase()}`).tab).toBe(tab);
	});

	it('falls back to standings for unknown tabs and tabs the tournament does not have', () => {
		expect(parse('tab=nope').tab).toBe('standings');
		expect(parse('tab=constructor', '#constructor').tab).toBe('standings');
		expect(parse('tab=staff', '', { ...tournament, staff: [] }).tab).toBe('standings');
	});

	it('opens the matches tab for match-only links and keeps an explicit tab', () => {
		expect(parse('match=gf-1')).toMatchObject({ tab: 'matches', match: { id: 'GF-1' } });
		expect(parse('tab=mappools&match=GF-1')).toMatchObject({
			tab: 'mappools',
			match: { id: 'GF-1' }
		});
		expect(parse('match=missing')).toMatchObject({ tab: 'standings', match: null });
	});

	it('reads sub-tabs', () => {
		expect(parse('tab=matches&view=list').matchesView).toBe('list');
		expect(parse('tab=qualifiers&view=team').qualifiersView).toBe('team');
		expect(parse('tab=mappools&round=round-of-32').round).toBe('round-of-32');
	});

	it('uses the qualifiers table that exists', () => {
		expect(parse('', '', { ...tournament, qualifiers: [] }).qualifiersView).toBe('team');
		expect(parse('view=team', '', { ...tournament, teamQualifiers: [] }).qualifiersView).toBe(
			'individual'
		);
	});

	it('keeps the older fragment links working', () => {
		expect(parse('', '#staff')).toMatchObject({ tab: 'staff', highlight: null });
		expect(parse('', '#staff=Some%20One')).toMatchObject({ tab: 'staff', highlight: 'some one' });
		expect(parse('', '#player=A')).toMatchObject({ tab: 'standings', highlight: 'a' });
		expect(parse('', '#match=GF-1')).toMatchObject({ tab: 'matches', match: { id: 'GF-1' } });
		expect(parse('tab=staff', '#staff=A')).toMatchObject({ tab: 'staff', highlight: 'a' });
	});

	it('ignores a fragment for another tab and survives malformed encoding', () => {
		expect(parse('tab=matches', '#staff=A')).toMatchObject({ tab: 'matches', highlight: null });
		expect(parse('', '#staff=%E0%A4%A')).toMatchObject({ tab: 'staff', highlight: '%e0%a4%a' });
	});
});

describe('buildTournamentSearch', () => {
	const build = (current: string, params: Parameters<typeof buildTournamentSearch>[1]) =>
		buildTournamentSearch(new URLSearchParams(current), params);

	it('omits the default tab and drops parameters that are not passed', () => {
		expect(build('tab=mappools&round=finals&match=GF-1', { tab: 'standings' })).toBe('');
	});

	it('writes a stable order and keeps unrelated parameters', () => {
		expect(
			build('match=X&ref=discord', { match: 'GF-1', round: 'finals', view: 'list', tab: 'matches' })
		).toBe('?ref=discord&tab=matches&view=list&round=finals&match=GF-1');
	});
});

describe('roundSlug', () => {
	it('makes readable slugs', () => {
		expect(roundSlug('Round of 32')).toBe('round-of-32');
		expect(roundSlug('3rd Place Match!')).toBe('3rd-place-match');
	});
});
