import { describe, expect, it } from 'vitest';
import {
	formatMappoolTab,
	formatPlacement,
	formatRoundChip,
	formatStaffRole,
	podiumColor
} from './tournamentLabels.ts';

describe('tournament labels', () => {
	it('shows the original text in English', () => {
		expect(formatPlacement('1st')).toBe('1st');
		expect(formatStaffRole('Map Pool Selector')).toBe('Map Pool Selector');
	});

	it('translates the usual placements and keeps the others', () => {
		expect(formatPlacement('1st', 'fr')).toBe('1er');
		expect(formatPlacement('12th', 'fr')).toBe('12e');
		expect(formatPlacement('Participant', 'fr')).toBe('Participation');
		expect(formatPlacement('Top 16', 'fr')).toBe('Top 16');
	});

	it('translates staff roles whatever their spelling in the sheet', () => {
		expect(formatStaffRole('Host/Organizer', 'fr')).toBe('Organisation');
		expect(formatStaffRole('Hosts', 'fr')).toBe('Organisation');
		expect(formatStaffRole('Map Pool Selectors', 'fr')).toBe('Sélection des mappools');
		expect(formatStaffRole('Mappool Selector', 'fr')).toBe('Sélection des mappools');
		expect(formatStaffRole('Statictian', 'fr')).toBe('Statistiques');
		expect(formatStaffRole('Cat herder', 'fr')).toBe('Cat herder');
	});

	it('colours a podium place by its rank, not by its position in the list', () => {
		expect(podiumColor(1)).toBe('text-amber-400');
		expect(podiumColor(2)).toBe('text-slate-300');
		expect(podiumColor(3)).toBe('text-orange-400');
	});

	it('leaves the map count out of the mappool tab when there are only packs', () => {
		const pack = { round: 'Finals', maps: [], packUrl: 'https://example.com/pack.osz' };
		expect(formatMappoolTab([pack])).toBe('Mappools');
		expect(formatMappoolTab([{ ...pack, maps: [{ slot: 'NM1', title: 'Song' }] }])).toBe(
			'Mappools (1)'
		);
		expect(formatMappoolTab([{ round: 'Finals', maps: [] }])).toBe('Mappools (0)');
	});

	it('gives no map count to a round whose maps are unknown', () => {
		expect(formatRoundChip({ round: 'Finals', maps: [] })).toBe('Finals');
		expect(formatRoundChip({ round: 'Finals', maps: [{ slot: 'NM1', title: 'Song' }] })).toBe(
			'Finals (1)'
		);
	});
});
