/**
 * Confirms medals which a first place on a map proves, without anyone opening that map's page.
 *
 * First places are worked out in the browser, so the server only hears of them as claims: from a
 * shared scan or from leader reports. It reads the claimed map's leaderboard itself, and the medal
 * follows from what upstream returns, as for any leaderboard the server reads. Claims can be forged,
 * so a player gets a few reads a day, no map is read twice within a month, the job stops as soon as
 * nothing is left to earn, and all of it waits its turn in the shared check queue.
 */
import type { MedalDefinition } from '#lib/models/medal.ts';
import { getClaimedFirstPlaces } from '#lib/services/analyticsStore.ts';
import { fetchBeatmapScoresFromApi } from '#lib/services/osudroidApi.ts';
import logger from '#lib/utils/logger.ts';
import { addCheck, canQueue } from './checkQueue.ts';
import { getMedalSet } from './definitions.ts';
import { getFirstChecks, getStoredMedals, saveFirstCheck } from './store.ts';

export const READS_PER_PLAYER_PER_DAY = 5;
const DAY = 86_400;
const REREAD_AFTER = 30 * DAY;
/** Claims looked at, to find a few which have not been read yet. */
const CLAIMS = 200;

const asksForRank = ({ rule }: MedalDefinition) =>
	(rule.type === 'score' || rule.type === 'collect') &&
	rule.all.some((condition) => condition.metric === 'mapRank');

/** Whether a first place could still earn `uid` something. */
function wanting(uid: number): boolean {
	const medals = (getMedalSet()?.medals ?? []).filter(asksForRank);
	if (!medals.length) return false;
	const earned = new Set(getStoredMedals(uid).map((medal) => medal.medalId));
	return medals.some((medal) => !earned.has(medal.id));
}

/** The claimed maps worth reading now, no more than what is left of today's reads. */
function unread(uid: number): string[] {
	const now = Math.floor(Date.now() / 1000);
	const checks = getFirstChecks(uid, now - REREAD_AFTER);
	const left = READS_PER_PLAYER_PER_DAY - checks.filter((c) => c.at > now - DAY).length;
	if (left <= 0) return [];
	const read = new Set(checks.map((c) => c.map));
	return getClaimedFirstPlaces(uid, CLAIMS)
		.filter((map) => !read.has(map))
		.slice(0, left);
}

/** Queue a check of the first places claimed for `uid`, if it could earn a medal. Never throws. */
export function queueFirstCheck(uid: number, client: string): boolean {
	try {
		if (!wanting(uid) || !canQueue('firsts', uid, client)) return false;
		const maps = unread(uid);
		if (!maps.length) return false;
		let requests = 0;
		const more = () => maps.length > 0 && wanting(uid);
		addCheck({
			kind: 'firsts',
			uid,
			client,
			run: async () => {
				// A page may have shown the answer meanwhile
				if (!wanting(uid)) return false;
				const map = maps.shift()!;
				// Noted first: a read which fails is not tried again on the next view either
				saveFirstCheck(uid, map);
				requests++;
				// Reading the leaderboard is what records the medal
				await fetchBeatmapScoresFromApi(map, 'score', 0);
				return more();
			},
			failed: more,
			finished: () =>
				logger.info({ uid, requests, earned: !wanting(uid) }, '🎖️ First place check done')
		});
		return true;
	} catch (err) {
		logger.warn({ err }, '⚠️ Could not queue a first place check');
		return false;
	}
}
