/**
 * Turns data the app has just fetched into medals. These never make an upstream request and never
 * throw: a medal problem must not break the page that brought the data.
 */
import type { MedalDefinition } from '#lib/models/medal.ts';
import type { BeatmapScore } from '#lib/models/beatmapScore.ts';
import type { ApiLeaderboardPlayer } from '#lib/services/osudroidApi.ts';
import logger from '#lib/utils/logger.ts';
import { getMedalSet } from './definitions.ts';
import {
	collectSightings,
	completeCollection,
	evaluateMedals,
	type Award,
	type Facts,
	type ScoreFact
} from './evaluate.ts';
import {
	getRegistration,
	saveAwards,
	saveRegistration,
	saveSightings,
	saveTotals
} from './store.ts';

const DAY_MS = 86_400_000;

/** Awards for medals collected over several visits. */
function collected(medals: MedalDefinition[], uid: number, facts: Facts): Award[] {
	const sightings = collectSightings(medals, facts);
	if (!sightings.length) return [];
	const seen = saveSightings(uid, sightings);
	return medals.flatMap(
		(medal) =>
			completeCollection(
				medal,
				seen.filter((s) => s.id === medal.id)
			) ?? []
	);
}

/** Remember a registration date the data carries, or add the remembered one to scores without. */
function withRegistration(facts: Facts): Facts {
	const { uid, account, scores } = facts;
	if (!uid) return facts;
	if (account?.registeredAt !== undefined) {
		saveRegistration(uid, account.registeredAt);
		return facts;
	}
	return scores?.length ? { ...facts, account: { registeredAt: getRegistration(uid) } } : facts;
}

function record(build: () => Facts[]): void {
	try {
		const medals: MedalDefinition[] | undefined = getMedalSet()?.medals;
		if (!medals?.length) return;
		const observed = build().map(withRegistration);
		saveTotals(
			observed.flatMap(({ uid, player }) => {
				if (!uid || !player) return [];
				const { playcount, rankedScore, pp } = player;
				return [{ uid, totals: { playcount, rankedScore, pp } }];
			})
		);
		saveAwards(
			observed.flatMap((facts) => {
				const { uid } = facts;
				if (!uid) return [];
				const awards = [...evaluateMedals(medals, facts), ...collected(medals, uid, facts)];
				return [{ uid, awards }];
			})
		);
	} catch (err) {
		logger.warn({ err }, '⚠️ Could not record medals');
	}
}

/** Upstream sends `0` for ranks and totals it does not have. */
const known = (value: number | null | undefined) => (value ? value : undefined);

const percent = (fraction: number | undefined) =>
	fraction === undefined ? undefined : fraction * 100;

const unixTime = (iso: string | undefined) => {
	const time = iso ? Date.parse(iso) : NaN;
	return Number.isNaN(time) ? undefined : Math.floor(time / 1000);
};

const daysSince = (iso: string | undefined) => {
	const time = iso ? Date.parse(iso) : NaN;
	return Number.isNaN(time) ? undefined : Math.floor((Date.now() - time) / DAY_MS);
};

type RawMod = string | { acronym: string; settings?: Record<string, unknown> } | null;

/** Mod acronyms and speed, from the shape upstream sends. `null` means "not said", not "none". */
function readMods(raw: unknown): { mods?: string[]; speed?: number } {
	if (!Array.isArray(raw)) return {};
	const mods: string[] = [];
	let speed = 1;
	for (const mod of raw as RawMod[]) {
		if (mod === null) continue;
		if (typeof mod === 'string') {
			mods.push(mod);
			continue;
		}
		mods.push(mod.acronym);
		const rate = mod.settings?.rateMultiplier;
		if (mod.acronym === 'CS' && typeof rate === 'number') speed = rate;
	}
	return { mods, speed };
}

interface ProfilePlay {
	ScoreId: number;
	MapScore?: number;
	MapCombo?: number;
	MapRank?: string;
	MapMiss?: number;
	MapAccuracy?: number;
	MapPP?: number | null;
	MapPerfect?: number;
	MapGood?: number;
	MapBad?: number;
	PlayedDate?: string;
	Mods?: unknown;
	MapHash?: string;
	Filename?: string;
}

interface Profile {
	UserId: number;
	OverallPlaycount?: number;
	OverallScore?: number;
	OverallPP?: number;
	OverallAccuracy?: number;
	GlobalRank?: number;
	CountryRank?: number;
	Registered?: string;
	LastLogin?: string;
	Top50Plays?: ProfilePlay[] | null;
	Last50Scores?: ProfilePlay[] | null;
}

function fromPlay(play: ProfilePlay): ScoreFact[] {
	const date = Math.floor(Date.parse(play.PlayedDate ?? '') / 1000);
	if (!date) return [];
	return [
		{
			scoreId: play.ScoreId,
			date,
			score: play.MapScore,
			combo: play.MapCombo,
			grade: play.MapRank,
			miss: play.MapMiss,
			accuracy: percent(play.MapAccuracy),
			pp: known(play.MapPP),
			perfect: play.MapPerfect,
			good: play.MapGood,
			bad: play.MapBad,
			map: play.MapHash,
			filename: play.Filename,
			...readMods(play.Mods)
		}
	];
}

function fromRow(row: BeatmapScore): ScoreFact {
	return {
		scoreId: row.id,
		date: row.date,
		score: row.score,
		combo: row.combo,
		grade: row.mark,
		miss: row.miss,
		accuracy: percent(row.accuracy),
		pp: known(row.pp),
		perfect: row.perfect,
		good: row.good,
		bad: row.bad,
		map: row.hash,
		filename: row.filename,
		...readMods(row.mods)
	};
}

/** A profile response from the osu!droid API. */
export function observeProfile(profile: Profile): void {
	record(() => {
		const plays = [...(profile.Top50Plays ?? []), ...(profile.Last50Scores ?? [])];
		const unique = [...new Map(plays.map((p) => [p.ScoreId, p])).values()];
		const recent = new Set(profile.Last50Scores?.map((p) => p.ScoreId));
		// Inactive players come back with 0 PP and a meaningless accuracy
		const active = Boolean(profile.OverallPP);
		return [
			{
				uid: profile.UserId,
				account: {
					registeredAt: unixTime(profile.Registered),
					lastLoginAt: unixTime(profile.LastLogin)
				},
				player: {
					playcount: profile.OverallPlaycount,
					rankedScore: known(profile.OverallScore),
					pp: known(profile.OverallPP),
					accuracy: active ? percent(profile.OverallAccuracy) : undefined,
					globalRank: known(profile.GlobalRank),
					countryRank: known(profile.CountryRank),
					accountAgeDays: daysSince(profile.Registered),
					registeredAt: unixTime(profile.Registered),
					daysSinceLogin: daysSince(profile.LastLogin)
				},
				scores: unique
					.flatMap(fromPlay)
					.map((fact) => ({ ...fact, recent: recent.has(fact.scoreId) }))
			}
		];
	});
}

/** One page of the main leaderboard. The position on the page gives the rank. */
export function observeLeaderboard(
	players: ApiLeaderboardPlayer[],
	query: { type: string; region: string; page: number; limit: number }
): void {
	record(() =>
		players.map((player, index) => {
			const position = (query.page - 1) * query.limit + index + 1;
			const byPp = query.type === 'pp';
			const world = query.region === 'all';
			return {
				uid: player.UserId,
				player: {
					playcount: player.OverallPlaycount,
					accuracy: player.OverallPP === 0 ? undefined : percent(player.OverallAccuracy),
					pp: known(player.OverallPP),
					rankedScore: known(player.OverallScore),
					// Profile ranks are PP ranks, so the score leaderboard says nothing about them
					globalRank: byPp && world ? position : undefined,
					countryRank: byPp && !world ? position : undefined
				}
			};
		})
	);
}

/** Score rows of one beatmap: every listed player, not only the one being looked at. */
export function observeBeatmapScores(rows: BeatmapScore[], order: string, page: number): void {
	record(() =>
		rows.map((row, index) => ({
			uid: row.uid,
			scores: [
				{ ...fromRow(row), mapRank: order === 'score' && page === 0 ? index + 1 : undefined }
			]
		}))
	);
}

/** Score rows of one player. */
export function observePlayerScores(uid: number, rows: BeatmapScore[]): void {
	record(() => [{ uid, scores: rows.map(fromRow) }]);
}
