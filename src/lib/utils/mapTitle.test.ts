import { describe, expect, it } from 'vitest';
import { parseMapTitle } from './mapTitle.ts';

describe('parseMapTitle', () => {
	it('splits artist, title and difficulty', () => {
		expect(parseMapTitle('Artist - Song [Insane]')).toEqual({
			artist: 'Artist',
			title: 'Song',
			difficulty: 'Insane'
		});
	});

	it('keeps brackets and dashes that belong to the title or the difficulty', () => {
		expect(parseMapTitle('A - Song (flip) [Edit] [It - ends]')).toEqual({
			artist: 'A',
			title: 'Song (flip) [Edit]',
			difficulty: 'It - ends'
		});
		expect(parseMapTitle('A - Song [Hard [4K]]').difficulty).toBe('Hard [4K]');
	});

	it('leaves out what is not there', () => {
		expect(parseMapTitle('Song')).toEqual({ title: 'Song' });
		expect(parseMapTitle('A - Song (Extreme)')).toEqual({ artist: 'A', title: 'Song (Extreme)' });
	});
});
