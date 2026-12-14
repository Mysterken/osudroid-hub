import type { Tournament, TournamentMatch, TournamentSummary } from '#lib/models/tournament.ts';
import { getMatchOgFingerprint } from '#lib/services/og/matchOgFingerprint.ts';

export interface TournamentSeoMeta {
	title: string;
	description: string;
	canonicalUrl: string;
	imageUrl?: string;
	imageWidth?: number;
	imageHeight?: number;
	twitterCard: 'summary_large_image' | 'summary';
	jsonLd: string;
}

function safeJsonLd(payload: Record<string, unknown>): string {
	return JSON.stringify(payload).replace(/</g, '\\u003c');
}

export function buildTournamentArchiveSeo(
	tournaments: TournamentSummary[],
	origin: string
): TournamentSeoMeta {
	const official = tournaments.filter((t) => (t.category ?? 'official') === 'official');
	const latestBanner = tournaments.find((t) => t.bannerUrl)?.bannerUrl;
	const canonicalUrl = `${origin}/tournaments`;
	const title = 'Tournaments Archive - osu!droid Hub';
	const description =
		official.length > 0
			? `Unified archive of ${official.length} osu!droid Discord Tournaments: standings, interactive brackets, mappools, qualifiers, and All-Time Hall of Fame.`
			: 'Unified archive of osu!droid Discord Tournaments: standings, mappools, brackets, winners, and player histories.';

	const jsonLd = safeJsonLd({
		'@context': 'https://schema.org',
		'@type': 'CollectionPage',
		name: title,
		description,
		url: canonicalUrl,
		...(latestBanner ? { image: latestBanner } : {}),
		mainEntity: {
			'@type': 'ItemList',
			numberOfItems: tournaments.length,
			itemListElement: tournaments.slice(0, 20).map((t, idx) => ({
				'@type': 'ListItem',
				position: idx + 1,
				name: t.name,
				url: `${origin}/tournaments/${t.slug}`
			}))
		}
	});

	return {
		title,
		description,
		canonicalUrl,
		imageUrl: latestBanner,
		twitterCard: latestBanner ? 'summary_large_image' : 'summary',
		jsonLd
	};
}

function formatStandingLabel(tournament: Tournament): string | undefined {
	const winner = tournament.standings.find((s) => (s.placementRank ?? 999) === 1);
	if (!winner) return undefined;
	if (winner.teamName) return winner.teamName;
	return winner.players.map((p) => p.username).join(' & ') || undefined;
}

function buildMatchSeoMeta(
	tournament: Tournament,
	match: TournamentMatch,
	origin: string
): TournamentSeoMeta {
	const idPrefix = match.id ? `${match.id}: ` : '';
	const scoreLine = `${match.teamA} ${match.scoreA}–${match.scoreB} ${match.teamB}`;
	const title = `${idPrefix}${scoreLine} — ${tournament.shortName} - osu!droid Hub`;
	const mapCount = match.maps?.length ?? 0;
	const mapSuffix = mapCount > 0 ? ` across ${mapCount} maps` : '';
	const description = `${match.round} match in ${tournament.name} (${tournament.year}). Final score: ${scoreLine}${mapSuffix}.`;
	const canonicalUrl = match.id
		? `${origin}/tournaments/${tournament.slug}?match=${encodeURIComponent(match.id)}`
		: `${origin}/tournaments/${tournament.slug}`;
	const ogImageUrl = match.id
		? `${origin}/api/og/tournaments/${encodeURIComponent(tournament.slug)}?match=${encodeURIComponent(match.id)}&v=${getMatchOgFingerprint(tournament, match)}`
		: tournament.bannerUrl;

	const jsonLd = safeJsonLd({
		'@context': 'https://schema.org',
		'@type': 'SportsEvent',
		name: `${match.round}: ${match.teamA} vs ${match.teamB}`,
		description,
		url: canonicalUrl,
		startDate: tournament.startDate,
		...(tournament.endDate ? { endDate: tournament.endDate } : {}),
		...(ogImageUrl ? { image: ogImageUrl } : {}),
		competitor: [
			{ '@type': 'SportsTeam', name: match.teamA },
			{ '@type': 'SportsTeam', name: match.teamB }
		],
		superEvent: {
			'@type': 'SportsEvent',
			name: tournament.name,
			url: `${origin}/tournaments/${tournament.slug}`
		}
	});

	return {
		title,
		description,
		canonicalUrl,
		imageUrl: ogImageUrl,
		...(match.id ? { imageWidth: 1200, imageHeight: 630 } : {}),
		twitterCard: ogImageUrl ? 'summary_large_image' : 'summary',
		jsonLd
	};
}

export function buildTournamentDetailSeo(
	tournament: Tournament,
	origin: string,
	selectedMatch?: TournamentMatch | null
): TournamentSeoMeta {
	if (selectedMatch) {
		return buildMatchSeoMeta(tournament, selectedMatch, origin);
	}

	const totalMaps = (tournament.mappools ?? []).reduce((sum, r) => sum + r.maps.length, 0);
	const matchCount = tournament.matches?.length ?? 0;
	const dateSpan = tournament.endDate
		? `${tournament.startDate} to ${tournament.endDate}`
		: tournament.startDate;
	const champion = formatStandingLabel(tournament);
	const championSuffix = champion ? ` Champion: ${champion}.` : '';
	const title = `${tournament.name} (${tournament.shortName}) - osu!droid Hub`;
	const description = `${tournament.name} (${tournament.format}, ${dateSpan}). ${tournament.standings.length} participants, ${totalMaps} mappool maps, ${matchCount} matches.${championSuffix}`;
	const canonicalUrl = `${origin}/tournaments/${tournament.slug}`;

	const jsonLd = safeJsonLd({
		'@context': 'https://schema.org',
		'@type': 'SportsEvent',
		name: tournament.name,
		description,
		url: canonicalUrl,
		startDate: tournament.startDate,
		...(tournament.endDate ? { endDate: tournament.endDate } : {}),
		eventStatus:
			tournament.status === 'upcoming'
				? 'https://schema.org/EventScheduled'
				: 'https://schema.org/EventCompleted',
		...(tournament.bannerUrl ? { image: tournament.bannerUrl } : {}),
		...(champion ? { winner: { '@type': 'Person', name: champion } } : {})
	});

	return {
		title,
		description,
		canonicalUrl,
		imageUrl: tournament.bannerUrl,
		twitterCard: tournament.bannerUrl ? 'summary_large_image' : 'summary',
		jsonLd
	};
}
