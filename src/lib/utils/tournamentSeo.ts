import { countTournamentPlayers } from './tournamentPlayers.ts';
import { m } from '#lib/paraglide/messages.js';
import { formatDate } from '#lib/utils/format.ts';
import { localHref } from '#lib/utils/localHref.ts';
import type { Tournament, TournamentMatch, TournamentSummary } from '#lib/models/tournament.ts';
import { getMatchOgFingerprint } from '#lib/services/og/matchOgFingerprint.ts';

export interface TournamentSeoMeta {
	title: string;
	description: string;
	canonicalUrl: string;
	imageUrl?: string;
	imageWidth?: number;
	imageHeight?: number;
	jsonLd: string;
}

/** Social previews need a full address; an own banner is stored as a path on this site. */
const absolute = (url: string | undefined, origin: string) =>
	url?.startsWith('/') ? `${origin}${url}` : url;

function safeJsonLd(payload: Record<string, unknown>): string {
	return JSON.stringify(payload).replace(/</g, '\\u003c');
}

export function buildTournamentArchiveSeo(
	tournaments: TournamentSummary[],
	origin: string
): TournamentSeoMeta {
	const official = tournaments.filter((t) => (t.category ?? 'official') === 'official');
	const latestBanner = absolute(tournaments.find((t) => t.bannerUrl)?.bannerUrl, origin);
	const canonicalUrl = `${origin}${localHref('/tournaments')}`;
	const title = `${m.archive_title()} - osu!droid Hub`;
	const description =
		official.length > 0 ? m.archive_seo_count({ count: official.length }) : m.archive_seo();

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
				url: `${origin}${localHref(`/tournaments/${t.slug}`)}`
			}))
		}
	});

	return {
		title,
		description,
		canonicalUrl,
		imageUrl: latestBanner,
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
	const scoreLine = match.scoresUnknown
		? `${match.teamA} vs ${match.teamB}`
		: `${match.teamA} ${match.scoreA}–${match.scoreB} ${match.teamB}`;
	const title = `${idPrefix}${scoreLine} — ${tournament.shortName} - osu!droid Hub`;
	const mapCount = match.maps?.length ?? 0;
	const summary = {
		round: match.round,
		tournament: tournament.name,
		year: tournament.year,
		score: scoreLine
	};
	const description =
		mapCount > 0
			? m.tournament_seo_match_maps({ ...summary, count: mapCount })
			: m.tournament_seo_match(summary);
	const tournamentUrl = `${origin}${localHref(`/tournaments/${tournament.slug}`)}`;
	const canonicalUrl = match.id
		? `${tournamentUrl}?match=${encodeURIComponent(match.id)}`
		: tournamentUrl;
	const ogImageUrl = match.id
		? `${origin}/api/og/tournaments/${encodeURIComponent(tournament.slug)}?match=${encodeURIComponent(match.id)}&v=${getMatchOgFingerprint(tournament, match)}`
		: absolute(tournament.bannerUrl, origin);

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
			url: tournamentUrl
		}
	});

	return {
		title,
		description,
		canonicalUrl,
		imageUrl: ogImageUrl,
		...(match.id ? { imageWidth: 1200, imageHeight: 630 } : {}),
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
		? m.tournament_date_range({
				start: formatDate(tournament.startDate),
				end: formatDate(tournament.endDate)
			})
		: formatDate(tournament.startDate);
	const champion = formatStandingLabel(tournament);
	const championSuffix = champion ? ` ${m.tournament_seo_champion({ champion })}` : '';
	const title = `${tournament.name} (${tournament.shortName}) - osu!droid Hub`;
	const players = countTournamentPlayers(tournament);
	const details = {
		name: tournament.name,
		format: tournament.format,
		dates: dateSpan,
		maps: totalMaps,
		matches: matchCount
	};
	const summary = tournament.ranking?.length
		? m.tournament_seo_ranking({
				name: tournament.name,
				dates: dateSpan,
				participants: tournament.participantCount ?? tournament.ranking.length,
				maps: totalMaps,
				count: tournament.ranking.length
			})
		: players
			? m.tournament_seo({ ...details, participants: players })
			: m.tournament_seo_unknown_players(details);
	const description = `${summary}${championSuffix}`;
	const canonicalUrl = `${origin}${localHref(`/tournaments/${tournament.slug}`)}`;

	const bannerUrl = absolute(tournament.bannerUrl, origin);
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
		...(bannerUrl ? { image: bannerUrl } : {}),
		...(champion ? { winner: { '@type': 'Person', name: champion } } : {})
	});

	return {
		title,
		description,
		canonicalUrl,
		imageUrl: bannerUrl,
		jsonLd
	};
}
