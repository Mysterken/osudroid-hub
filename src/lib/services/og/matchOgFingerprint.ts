import type { Tournament, TournamentMatch } from '#lib/models/tournament.ts';

function fnv1a32(input: string, seed: number): number {
	let hash = seed >>> 0;
	for (let i = 0; i < input.length; i++) {
		hash ^= input.charCodeAt(i);
		hash = Math.imul(hash, 0x01000193);
	}
	return hash >>> 0;
}

/**
 * Compute a deterministic, browser-safe 10-char hex fingerprint for a match OG image.
 * Used for both disk cache keys and `og:image` `?v=` cache-busting on updated match results.
 */
export function getMatchOgFingerprint(tournament: Tournament, match: TournamentMatch): string {
	const payload = JSON.stringify({
		v: 2,
		t: tournament.shortName,
		b: tournament.bannerUrl,
		a: tournament.accentColor,
		r: match.round,
		tA: match.teamA,
		tB: match.teamB,
		sA: match.scoreA,
		sB: match.scoreB,
		u: match.scoresUnknown,
		w: match.winner,
		rt: match.resultType,
		cA: match.countryA,
		cB: match.countryB,
		uA: match.uidA,
		uB: match.uidB,
		pA: match.playersA?.map((p) => [p.uid ?? p.username, p.countryCode]),
		pB: match.playersB?.map((p) => [p.uid ?? p.username, p.countryCode]),
		m: match.maps?.length ?? 0,
		n: match.note ?? ''
	});

	const h1 = fnv1a32(payload, 0x811c9dc5).toString(16).padStart(8, '0');
	const h2 = fnv1a32(payload, 0x9e3779b9).toString(16).padStart(8, '0');
	return (h1 + h2).slice(0, 10);
}
