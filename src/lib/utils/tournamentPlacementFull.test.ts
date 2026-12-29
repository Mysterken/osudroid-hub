import { describe, expect, it } from 'vitest';
import { formatPlacementFull } from './tournamentLabels.ts';

describe('formatPlacementFull', () => {
	it('writes out the codes of the archived sheets', () => {
		for (const code of ['Q', 'QL', 'QLF', 'Qualify']) {
			expect(formatPlacementFull(code, 'en')).toBe('Qualifiers');
		}
		expect(formatPlacementFull('R16', 'en')).toBe('Round of 16');
		expect(formatPlacementFull('RO32', 'fr')).toBe('Seizièmes de finale');
		expect(formatPlacementFull('SF', 'fr')).toBe('Demi-finales');
	});

	it('leaves places and unknown codes as before', () => {
		expect(formatPlacementFull('Top 8', 'en')).toBe('Top 8');
		expect(formatPlacementFull('2nd', 'fr')).toBe('2e');
		expect(formatPlacementFull("P'", 'en')).toBe("P'");
	});
});
