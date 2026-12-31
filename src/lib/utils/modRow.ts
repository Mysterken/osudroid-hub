/** The mods that have an icon in `assets/modicons`. */
export const ICON_MODS = new Set(
	'AP AT CM DT EZ FL HD HF HR HT NC NF PF PR RX SD SO TP'.split(' ')
);

type Mod = string | { acronym: string };

/** What a row of mods draws: the icons, then the speed boxes. Others (NM, RV6) show nothing. */
export function shownMods(mods: Mod[]): string[] {
	const names = mods.map((mod) => (typeof mod === 'string' ? mod : mod.acronym));
	return [
		...names.filter((name) => ICON_MODS.has(name)),
		...names.filter((name) => name.startsWith('x'))
	];
}

/** Icon width on a phone card, or on a wider one. */
export const modIconWidth = (wide: boolean) => (wide ? 34 : 27);

/** The smallest an icon gets before a phone card wraps its strip. */
const MIN_ICON = 16;
/** The width a speed box draws at: `x1.5`, or wider with two decimals, padded more on a wide card. */
const boxWidth = (label: string, wide: boolean) => (label.length > 4 ? 39 : 32) + (wide ? 4 : 0);

/** Icons never touch: the space between two of them. */
export const modGap = (wide: boolean) => (wide ? 5 : 4);
/** A phone row too full even at the smallest icons closes up to this. */
const MIN_GAP = 2;

/** The width of a row of mods, from the width of one icon and of one gap. */
function rowWidth(mods: Mod[], wide: boolean, icon: number, gap: number): number {
	const shown = shownMods(mods);
	if (!shown.length) return 0;
	const boxes = shown.filter((name) => name.startsWith('x'));
	return (
		(shown.length - boxes.length) * icon +
		boxes.reduce((total, name) => total + boxWidth(name, wide), 0) +
		(shown.length - 1) * gap
	);
}

/** The width in px of a row of mods at full size, `icon` wide each. */
export const modRowWidth = (mods: Mod[], wide: boolean, icon = modIconWidth(wide)) =>
	rowWidth(mods, wide, icon, modGap(wide));

/** The least width in px a phone card gives a row of mods. */
export const modRowMinWidth = (mods: Mod[]) => rowWidth(mods, false, MIN_ICON, MIN_GAP);

/** The gap as CSS: on a phone the icons shrink first, the gaps only once icons are smallest. */
export function modGapStyle(mods: Mod[], wide: boolean): string {
	const gaps = shownMods(mods).length - 1;
	if (wide || gaps < 1) return `${modGap(wide)}px`;
	const solid = rowWidth(mods, false, MIN_ICON, 0);
	return `clamp(${MIN_GAP}px, calc((100% - ${solid}px) / ${gaps}), ${modGap(wide)}px)`;
}
