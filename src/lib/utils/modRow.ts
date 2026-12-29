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

/** The least width in px such a row takes once its icons overlap as far as they may. */
export function modRowMinWidth(mods: Mod[]): number {
	const shown = shownMods(mods);
	const boxes = shown.filter((name) => name.startsWith('x')).length;
	const icons = shown.length - boxes;
	return (icons ? 22 + (icons - 1) * 10 : 0) + boxes * 40;
}
