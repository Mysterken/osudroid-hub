import type { BeatmapScore } from '#lib/models/beatmapScore.ts';
import type { ApiPlay } from '#lib/models/play.ts';

export type ScanMode = 'quick' | 'deep';

export type ScannerStatus =
	'idle' | 'scraping_profile' | 'scanning_firsts' | 'rate_limited' | 'done' | 'failed';

export type RawPpPlay = {
	hash: string;
	date: number;
	pp: number;
};

export type BestScoreSummary = {
	score: number;
	pp: number;
	mark: string;
	id?: number;
	filename?: string;
	date?: number;
	accuracy?: number;
	combo?: number;
	mods?: string;
};

export type AnalyticsStats = {
	playCount: number;
	maxCombo: number;
	maxComboPlay: BeatmapScore | null;
	highestScore: BeatmapScore | null;
	grades: Record<string, number>;
	hits: { perfect: number; geki: number; good: number; katu: number; bad: number; miss: number };
	mods: Record<string, { count: number; ppCount: number; totalPp: number; avgPp: number }>;
	timeline: Record<string, number>;
	ppTimeline: { date: number; cumulativePp: number }[];
	mappers: Record<string, number>;
	artists: Record<string, number>;
	firstPlaces: ApiPlay[];
	duplicateHashes: number;
};

export type SavedAnalyticsState = {
	mode: ScanMode;
	stats: AnalyticsStats;
	lastScoreId: number;
	pagesFetched: number;
	hashesTotal: number;
	hashesChecked: number;
	checkedHashes: string[];
	rawPpPlays: RawPpPlay[];
	bestScores: Record<string, BestScoreSummary>;
	status: ScannerStatus;
	lastUpdated: number;
};

export type BeatmapLeaderRecord = {
	hash: string;
	topUid: number | null;
	topUsername: string | null;
	topScore: number;
	topPp: number | null;
	topScoreId: number | null;
	checkedAt: number;
};

export type PruneFirstsCandidate = {
	hash: string;
	bestScore: number;
};

export type PruneFirstsResponse = {
	confirmed: string[];
	skipped: string[];
	toVerify: string[];
};
