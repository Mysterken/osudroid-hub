import { describe, expect, it } from 'vitest';
import { formatPlacement, formatStaffRole } from './tournamentLabels.ts';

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
});
