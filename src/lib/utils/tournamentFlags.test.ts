import { describe, expect, it } from 'vitest';
import {
	getMatchWinner,
	getStandingsEntityLabel,
	resolveTeamCountryDisplay
} from './tournamentFlags.ts';

describe('tournamentFlags', () => {
	it('returns single flag and country name when all players share a country', () => {
		const res = resolveTeamCountryDisplay(
			[
				{ country: 'South Korea', countryCode: 'KR' },
				{ country: 'South Korea', countryCode: 'kr' }
			],
			'KR',
			'South Korea',
			'2v2'
		);
		expect(res).toEqual({
			codes: ['KR'],
			label: 'South Korea',
			isMixed: false,
			tooltip: 'South Korea'
		});
	});

	it('returns all unique flags and Mixed label when teammates are from different countries', () => {
		const res = resolveTeamCountryDisplay(
			[
				{ country: 'Brazil', countryCode: 'BR' },
				{ country: 'Poland', countryCode: 'PL' }
			],
			'BR',
			'Brazil',
			'2v2'
		);
		expect(res).toEqual({
			codes: ['BR', 'PL'],
			label: 'Mixed',
			isMixed: true,
			tooltip: 'Brazil / Poland'
		});
	});

	it('respects country format fallback over individual player codes', () => {
		const res = resolveTeamCountryDisplay(
			[{ country: 'Germany', countryCode: 'DE' }],
			'EU',
			'Europe',
			'country'
		);
		expect(res.codes).toEqual(['EU']);
		expect(res.label).toBe('Europe');
		expect(res.isMixed).toBe(false);
	});

	it('returns format-aware standings header labels', () => {
		expect(getStandingsEntityLabel('1v1')).toBe('Player');
		expect(getStandingsEntityLabel('2v2')).toBe('Team');
		expect(getStandingsEntityLabel('team')).toBe('Team');
		expect(getStandingsEntityLabel('country')).toBe('Country');
	});

	it('prefers explicit match winner over map-point counts for cumulative-score matches', () => {
		expect(getMatchWinner({ scoreA: 3, scoreB: 4, winner: 'A' })).toBe('A');
		expect(getMatchWinner({ scoreA: 5, scoreB: 5, winner: 'B' })).toBe('B');
		expect(getMatchWinner({ scoreA: 4, scoreB: 1 })).toBe('A');
		expect(getMatchWinner({ scoreA: 0, scoreB: 0 })).toBeUndefined();
	});
});
