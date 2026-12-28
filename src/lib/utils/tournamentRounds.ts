const ROUND_ORDER = [
	'qualifiers',
	'play-off',
	'group stage',
	'round of 64',
	'round of 32',
	'1st round',
	'2nd round',
	'round 1',
	'round of 16',
	'quarterfinals',
	'semifinals',
	'finals',
	'losers round of 32',
	'losers round of 16',
	'losers round 1',
	'losers quarterfinals',
	'losers round 2',
	'losers round 3',
	'losers round 4',
	'losers semifinals',
	'losers finals',
	'cross bracket finals',
	'3rd place match',
	'grand finals'
];

/** Playing order of the rounds of one bracket. */
export function sortRoundNames(a: string, b: string): number {
	const al = a.toLowerCase();
	const bl = b.toLowerCase();
	const exactA = ROUND_ORDER.indexOf(al);
	const exactB = ROUND_ORDER.indexOf(bl);
	const ia = exactA !== -1 ? exactA : ROUND_ORDER.findIndex((r) => al.includes(r));
	const ib = exactB !== -1 ? exactB : ROUND_ORDER.findIndex((r) => bl.includes(r));
	if (ia !== -1 && ib !== -1) return ia - ib;
	if (ia !== -1) return -1;
	if (ib !== -1) return 1;
	return a.localeCompare(b);
}
