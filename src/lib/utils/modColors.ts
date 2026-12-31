import { modOfSlot } from '#lib/utils/qualifierBoard.ts';

interface ModColor {
	/** Text on a dark panel. */
	text: string;
	/** Text on a light panel. */
	dark: string;
	/** Tag on artwork. */
	tag: string;
}

const COLORS: Record<string, ModColor> = {
	NM: { text: 'text-blue-400', dark: 'text-blue-700', tag: 'bg-sky-300 text-black' },
	HD: { text: 'text-yellow-400', dark: 'text-[#7A5200]', tag: 'bg-yellow-300 text-black' },
	HR: { text: 'text-red-400', dark: 'text-red-700', tag: 'bg-red-300 text-black' },
	DT: { text: 'text-purple-400', dark: 'text-purple-700', tag: 'bg-purple-300 text-black' },
	PR: { text: 'text-green-400', dark: 'text-green-800', tag: 'bg-green-300 text-black' },
	FM: { text: 'text-teal-300', dark: 'text-teal-800', tag: 'bg-teal-300 text-black' }
};
const OTHER: ModColor = {
	text: 'text-pink-400',
	dark: 'text-pink-700',
	tag: 'bg-pink-300 text-black'
};

/** Colours of a map slot such as `HD2`. Mods an event made up share one. */
export const getModColor = (slot: string): ModColor => COLORS[modOfSlot(slot)] ?? OTHER;
