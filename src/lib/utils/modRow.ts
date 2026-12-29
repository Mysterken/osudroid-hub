/** What a row of mods draws: the icons, then the speed boxes. Others (NM, RV6) show nothing. */
const ICONS = new Set('AP AT CM DT EZ FL HD HF HR HT NC NF PF PR RX SD SO TD TP'.split(' '));

type Mod = string | { acronym: string };

export function shownMods(mods: Mod[]): string[] {
	const names = mods.map((mod) => (typeof mod === 'string' ? mod : mod.acronym));
	return [
		...names.filter((name) => ICONS.has(name)),
		...names.filter((name) => name.startsWith('x'))
	];
}

/**
 * Icon width on a phone, or on a wider card. A phone card crowded with mods shrinks them a little.
 */
export function modIconWidth(mods: Mod[], wide: boolean): number {
	if (wide) return 34;
	return shownMods(mods).length > 3 ? 24 : 28;
}

/** How much of an icon stays in view at the most overlap, and the room a speed box takes. */
export const MOD_STEP = 9;
const BOX = 42;

function rowWidth(mods: Mod[], step: number): number {
	const shown = shownMods(mods);
	const boxes = shown.filter((name) => name.startsWith('x')).length;
	const icons = shown.length - boxes;
	return (icons ? modIconWidth(mods, false) + (icons - 1) * step : 0) + boxes * BOX;
}

/** The least width in px a phone's row takes once its icons overlap as far as they may. */
export const modRowMinWidth = (mods: Mod[]) => rowWidth(mods, MOD_STEP);

/** The width in px it takes with room to spare. */
export const modRowFullWidth = (mods: Mod[]) => rowWidth(mods, modIconWidth(mods, false) - 4);
