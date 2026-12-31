import type { PageServerLoad } from './$types';
import { getLeaderboard, type LeaderboardPlayer } from '#lib/services/leaderboardService.ts';
import { getHomeTournaments } from '#lib/services/tournamentService.ts';
import logger from '#lib/utils/logger.ts';

const TOP_PLAYERS = 8;
/** Enough for a cached list; a slower one arrives after the page, which must not wait for it. */
const PATIENCE_MS = 100;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export const load: PageServerLoad = async () => {
	const topPlayers: Promise<LeaderboardPlayer[] | null> = getLeaderboard(
		'pp',
		'all',
		1,
		TOP_PLAYERS
	)
		.then(({ players }) => players)
		.catch((err) => {
			logger.warn({ err }, 'Could not load the top players of the home page');
			return null;
		});

	const ready = await Promise.race([
		topPlayers.then((players) => ({ players })),
		wait(PATIENCE_MS)
	]);

	return {
		tournaments: getHomeTournaments(),
		topPlayers: ready ? ready.players : topPlayers
	};
};
