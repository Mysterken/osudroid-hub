import { untrack } from 'svelte';
import { SvelteDate, SvelteMap, SvelteSet } from 'svelte/reactivity';
import { uploadSnapshot } from '#lib/utils/snapshotUpload.ts';
import { convertTitleToBeatmapMetadata, playUtils } from '#lib/utils/playUtils.ts';
import type { BeatmapScore } from '#lib/models/beatmapScore.ts';
import type { ApiPlay, Play } from '#lib/models/play.ts';
import type { GameLeaderboardResponse } from '#lib/services/osudroidApi.ts';
import type {
	AnalyticsStats,
	BestScoreSummary,
	PruneFirstsResponse,
	RawPpPlay,
	SavedAnalyticsState,
	ScanMode,
	ScannerStatus
} from '#lib/models/analytics.ts';

export type { AnalyticsStats, SavedAnalyticsState, ScanMode };

const API_BASE_URL = 'https://new.osudroid.moe/api2/frontend';
const GAME_API_BASE_URL = 'https://new.osudroid.moe/api2/game';
const DB_NAME = 'osudroid_hub_analytics';
const STORE_NAME = 'player_profiles';

type RateLimitBucket = 'score-search' | 'game-leaderboard';

interface LeaderBufferEntry {
	hash: string;
	topUid: number | null;
	topUsername: string | null;
	topScore: number;
	topPp: number | null;
	topScoreId: number | null;
}

// IndexedDB helpers (no-op in non-browser environments)
async function getDB(): Promise<IDBDatabase | null> {
	if (typeof indexedDB === 'undefined') return null;

	return new Promise((resolve, reject) => {
		const request = indexedDB.open(DB_NAME, 1);
		request.onupgradeneeded = () => {
			if (!request.result.objectStoreNames.contains(STORE_NAME)) {
				request.result.createObjectStore(STORE_NAME);
			}
		};
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
}

async function saveToDB(uid: number, data: SavedAnalyticsState): Promise<void> {
	const db = await getDB();
	if (!db) return;
	db.transaction(STORE_NAME, 'readwrite').objectStore(STORE_NAME).put(data, uid);
}

async function loadFromDB(uid: number): Promise<Partial<SavedAnalyticsState> | null> {
	const db = await getDB();
	if (!db) return null;

	return new Promise((resolve) => {
		const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(uid);
		request.onsuccess = () => resolve((request.result as Partial<SavedAnalyticsState>) ?? null);
		request.onerror = () => resolve(null);
	});
}

function createEmptyStats(): AnalyticsStats {
	return {
		playCount: 0,
		maxCombo: 0,
		maxComboPlay: null,
		highestScore: null,
		grades: { XH: 0, SH: 0, X: 0, S: 0, A: 0, B: 0, C: 0, D: 0 },
		hits: { perfect: 0, geki: 0, good: 0, katu: 0, bad: 0, miss: 0 },
		mods: {},
		timeline: {},
		ppTimeline: [],
		mappers: {},
		artists: {},
		firstPlaces: [],
		duplicateHashes: 0
	};
}

function gradePriority(mark: string): number {
	switch (mark) {
		case 'XH':
		case 'X':
			return 4;
		case 'SH':
		case 'S':
			return 3;
		case 'A':
			return 2;
		default:
			return 1;
	}
}

export class PlayerAnalyticsScanner {
	uid: number;
	status = $state<ScannerStatus>('idle');
	error = $state<string | null>(null);
	pagesFetched = $state(0);
	hashesTotal = $state(0);
	hashesChecked = $state(0);
	rateLimitCountdown = $state(0);
	/** The last snapshot did not reach the site. */
	uploadFailed = $state(false);
	lastUpdated = $state(0);
	lastScoreId = $state(0);
	prunedCount = $state(0);
	source = $state<'none' | 'local' | 'shared'>('none');
	stats = $state<AnalyticsStats>(createEmptyStats());
	mode = $state<ScanMode>('deep');

	private abortController: AbortController | null = null;
	private previousWorkingStatus: 'scraping_profile' | 'scanning_firsts' | null = null;
	private lastTop50Plays: Play[] = [];
	private topPpPlays: RawPpPlay[] = [];
	private rateLimiters: Record<RateLimitBucket, { nextRequestTime: number; remaining: number }> = {
		'score-search': { nextRequestTime: 0, remaining: 20 },
		'game-leaderboard': { nextRequestTime: 0, remaining: 20 }
	};

	private checkedHashes = new SvelteSet<string>();
	private rawPpPlays: RawPpPlay[] = [];
	private bestScores = new SvelteMap<string, BestScoreSummary>();
	private bestPlayByHash = new SvelteMap<string, BeatmapScore>();
	private initialLoadPromise: Promise<void>;
	private sharedSave: Promise<void> = Promise.resolve();

	constructor(uid: number) {
		this.uid = uid;
		this.initialLoadPromise = this.loadSavedState();
	}

	async loadSavedState(): Promise<void> {
		const [localResult, sharedResult] = await Promise.allSettled([
			loadFromDB(this.uid),
			this.fetchSharedSnapshot()
		]);

		const local = localResult.status === 'fulfilled' ? localResult.value : null;
		const shared = sharedResult.status === 'fulfilled' ? sharedResult.value : null;

		let chosen: Partial<SavedAnalyticsState> | null = null;
		let chosenSource: 'none' | 'local' | 'shared' = 'none';

		if (shared && local) {
			const sharedScore = shared.lastScoreId ?? 0;
			const localScore = local.lastScoreId ?? 0;
			if (
				sharedScore > localScore ||
				(sharedScore === localScore && (shared.lastUpdated ?? 0) >= (local.lastUpdated ?? 0))
			) {
				chosen = shared;
				chosenSource = 'shared';
			} else {
				chosen = local;
				chosenSource = 'local';
			}
		} else if (shared) {
			chosen = shared;
			chosenSource = 'shared';
		} else if (local) {
			chosen = local;
			chosenSource = 'local';
		}

		if (chosen) {
			this.hydrateState(chosen, chosenSource);
		}
	}

	private hydrateState(
		saved: Partial<SavedAnalyticsState>,
		source: 'none' | 'local' | 'shared'
	): void {
		this.mode = saved.mode || 'deep';
		this.stats = saved.stats
			? { ...createEmptyStats(), ...(saved.stats as Partial<AnalyticsStats>) }
			: createEmptyStats();
		// Earlier scans saved one bucket for each order the mods came in
		this.stats.mods = playUtils.mergeModStats(Object.entries(this.stats.mods));
		this.pagesFetched = saved.pagesFetched || 0;
		this.hashesTotal = saved.hashesTotal || 0;
		this.hashesChecked = saved.hashesChecked || 0;
		this.lastUpdated = saved.lastUpdated || 0;
		this.lastScoreId = saved.lastScoreId || 0;
		this.source = source;

		this.hydrateCheckedHashes(saved.checkedHashes);
		this.rawPpPlays = Array.isArray(saved.rawPpPlays) ? [...saved.rawPpPlays] : [];
		this.hydrateBestScores(saved.bestScores);
		this.status = this.normalizeSavedStatus(saved.status);

		if (this.stats.ppTimeline.length === 0 && this.rawPpPlays.length > 0) {
			this.buildPPTimeline([]);
		}
	}

	private hydrateCheckedHashes(savedHashes?: string[]): void {
		this.checkedHashes.clear();
		for (const hash of savedHashes ?? []) {
			this.checkedHashes.add(hash.toLowerCase());
		}
		for (const fp of this.stats.firstPlaces) {
			if (fp.Hash) this.checkedHashes.add(fp.Hash.toLowerCase());
		}
	}

	private hydrateBestScores(savedBestScores?: Record<string, BestScoreSummary>): void {
		this.bestScores.clear();
		if (!savedBestScores) return;
		for (const [hash, summary] of Object.entries(savedBestScores)) {
			this.bestScores.set(hash.toLowerCase(), summary);
		}
	}

	private normalizeSavedStatus(savedStatus?: ScannerStatus): ScannerStatus {
		const status = savedStatus ?? 'idle';
		const transient: ScannerStatus[] = ['scraping_profile', 'scanning_firsts', 'rate_limited'];
		return transient.includes(status) ? 'idle' : status;
	}

	private async fetchSharedSnapshot(): Promise<Partial<SavedAnalyticsState> | null> {
		if (typeof fetch === 'undefined') return null;

		try {
			const res = await fetch(`/api/users/${encodeURIComponent(String(this.uid))}/analytics`);
			if (!res.ok) return null;
			return (await res.json()) as Partial<SavedAnalyticsState>;
		} catch {
			return null;
		}
	}

	reset(): void {
		this.stats = createEmptyStats();
		this.pagesFetched = 0;
		this.hashesTotal = 0;
		this.hashesChecked = 0;
		this.rateLimitCountdown = 0;
		this.lastScoreId = 0;
		this.prunedCount = 0;
		this.uploadFailed = false;
		this.source = 'none';
		this.rateLimiters = {
			'score-search': { nextRequestTime: 0, remaining: 20 },
			'game-leaderboard': { nextRequestTime: 0, remaining: 20 }
		};
		this.checkedHashes.clear();
		this.rawPpPlays = [];
		this.topPpPlays = [];
		this.bestScores.clear();
		this.bestPlayByHash.clear();
		this.error = null;
		this.status = 'idle';
		this.saveState();
	}

	stop(): void {
		this.abortController?.abort();
		this.abortController = null;
		this.status = 'idle';
		this.rateLimitCountdown = 0;
		this.saveState();
		if (this.stats.playCount > 0) {
			void this.saveSharedState();
		}
	}

	private async enforceRateLimitDelay(bucket: RateLimitBucket, signal: AbortSignal): Promise<void> {
		const limiter = this.rateLimiters[bucket];
		const now = Date.now();

		if (now < limiter.nextRequestTime) {
			this.previousWorkingStatus =
				this.status === 'scraping_profile' || this.status === 'scanning_firsts'
					? this.status
					: this.previousWorkingStatus;
			this.status = 'rate_limited';

			const waitSeconds = Math.ceil((limiter.nextRequestTime - now) / 1000);
			for (let i = waitSeconds; i > 0; i--) {
				if (signal.aborted) throw new Error('Stopped by user');
				this.rateLimitCountdown = i;
				await new Promise((r) => setTimeout(r, 1000));
			}

			this.rateLimitCountdown = 0;
			if (this.previousWorkingStatus) this.status = this.previousWorkingStatus;
		}
	}

	private async fetchWithRateLimit(
		url: string,
		bucket: RateLimitBucket,
		signal: AbortSignal
	): Promise<Response> {
		const limiter = this.rateLimiters[bucket];
		let serverRetries = 0;

		while (true) {
			await this.enforceRateLimitDelay(bucket, signal);
			if (signal.aborted) throw new Error('Stopped by user');

			const res = await fetch(url, { signal });

			const resetSeconds = parseInt(
				res.headers.get('ratelimit-reset') || res.headers.get('retry-after') || '60',
				10
			);

			if (res.status === 429) {
				limiter.remaining = 0;
				limiter.nextRequestTime = Date.now() + (resetSeconds + 1) * 1000;
				continue;
			}

			if (res.status >= 500 && serverRetries < 2) {
				serverRetries++;
				await new Promise((r) => setTimeout(r, serverRetries * 1000));
				if (signal.aborted) throw new Error('Stopped by user');
				continue;
			}

			if (!res.ok) throw new Error(`API Error: ${res.status}`);

			const remainingStr = res.headers.get('ratelimit-remaining');
			if (remainingStr !== null) {
				const remaining = parseInt(remainingStr, 10);
				limiter.remaining = remaining;
				if (remaining <= 0) {
					limiter.nextRequestTime = Date.now() + (resetSeconds + 1) * 1000;
				}
			}

			return res;
		}
	}

	async start(
		forceRestart = false,
		mode: ScanMode = this.mode,
		top50Plays: Play[] = [],
		options?: { rankedOnly?: boolean }
	): Promise<void> {
		if (['scraping_profile', 'scanning_firsts', 'rate_limited'].includes(this.status)) return;

		await this.initialLoadPromise;

		if (forceRestart || (mode === 'deep' && this.lastScoreId > 0 && this.bestScores.size === 0)) {
			this.reset();
		}

		this.mode = mode;
		this.lastTop50Plays = top50Plays;
		this.error = null;
		this.prunedCount = 0;
		this.abortController = new AbortController();
		const signal = this.abortController.signal;

		try {
			await this.scrapeProfile(signal);
			if (signal.aborted) return;

			this.buildPPTimeline(top50Plays);

			if (this.mode === 'deep') {
				void this.saveSharedState();
				await this.verifyFirstPlaces(signal, options?.rankedOnly ?? false);
			} else {
				this.hashesTotal = this.bestScores.size;
				this.hashesChecked = this.checkedHashes.size;
				this.saveState();
			}

			if (signal.aborted) return;
			this.status = 'done';
			this.source = 'local';
			await this.saveSharedState();
		} catch (err: unknown) {
			this.handleScanError(err);
		} finally {
			this.rateLimitCountdown = 0;
			this.saveState();
		}
	}

	private async scrapeProfile(signal: AbortSignal): Promise<void> {
		this.status = 'scraping_profile';
		await this.fetchTopPpPlays(signal);
		if (signal.aborted) return;

		if (this.lastScoreId > 0) {
			await this.scrapeDelta(signal);
		} else {
			await this.scrapeFullHistory(signal);
		}
	}

	private async fetchTopPpPlays(signal: AbortSignal): Promise<void> {
		try {
			const res = await this.fetchWithRateLimit(
				`${API_BASE_URL}/score-search?uid=${this.uid}&order=pp&page=0`,
				'score-search',
				signal
			);
			const data: BeatmapScore[] = await res.json();
			if (!Array.isArray(data)) return;

			this.topPpPlays = data
				.filter((p) => Boolean(p.hash && p.date && p.pp && p.pp > 0))
				.map((p) => ({
					hash: String(p.hash).toLowerCase().trim(),
					date: p.date,
					pp: p.pp
				}));
		} catch (err: unknown) {
			if (err instanceof Error && err.name === 'AbortError') throw err;
		}
	}

	private async scrapeDelta(signal: AbortSignal): Promise<void> {
		let page = 0;
		// A new best keeps its row's id and only gets a new date, so ids do not follow date order.
		// Snapshots without dates can only be compared by id.
		const newestSeen = Math.max(0, ...[...this.bestScores.values()].map((b) => b.date ?? 0));
		let maxSeenId = this.lastScoreId;
		let added = 0;
		let reachedSeen = false;

		while (!reachedSeen) {
			if (signal.aborted) return;

			const res = await this.fetchWithRateLimit(
				`${API_BASE_URL}/score-search?uid=${this.uid}&order=date&page=${page}`,
				'score-search',
				signal
			);
			const data: BeatmapScore[] = await res.json();
			if (!Array.isArray(data) || !data.length) break;

			for (const play of data) {
				if (newestSeen ? play.date <= newestSeen : play.id <= this.lastScoreId) {
					reachedSeen = true;
					break;
				}
				if (play.id > maxSeenId) maxSeenId = play.id;
				this.recordPlay(play);
				added++;
			}

			if (data.length < 100) break;
			page++;
		}

		if (added > 0) {
			this.lastScoreId = maxSeenId;
			this.pagesFetched = Math.max(this.pagesFetched, Math.ceil(this.stats.playCount / 100));
			this.saveState();
		}
	}

	private async scrapeFullHistory(signal: AbortSignal): Promise<void> {
		let page = this.pagesFetched;

		while (true) {
			if (signal.aborted) return;

			const limiter = this.rateLimiters['score-search'];
			// Fetch page 0 alone first so small accounts (<100 plays) never over-fetch,
			// then batch up to 3 concurrent pages when rate-limit headroom allows.
			const batchSize =
				page > 0 && Date.now() >= limiter.nextRequestTime && limiter.remaining > 4 ? 3 : 1;
			const batchPages = Array.from({ length: batchSize }, (_, i) => page + i);

			const results = await Promise.all(
				batchPages.map(async (p) => {
					const res = await this.fetchWithRateLimit(
						`${API_BASE_URL}/score-search?uid=${this.uid}&order=sid&page=${p}`,
						'score-search',
						signal
					);
					const data: BeatmapScore[] = await res.json();
					return { page: p, data: Array.isArray(data) ? data : [] };
				})
			);

			let reachedEnd = false;
			for (const { page: fetchedPage, data } of results) {
				if (!data.length) {
					reachedEnd = true;
					break;
				}

				for (const play of data) {
					if (play.id > this.lastScoreId) this.lastScoreId = play.id;
					this.recordPlay(play);
				}

				this.pagesFetched = fetchedPage + 1;
				if (data.length < 100) {
					reachedEnd = true;
					break;
				}
			}

			if (this.pagesFetched > 0 && this.pagesFetched % 10 === 0) {
				this.buildPPTimeline(this.lastTop50Plays);
				this.saveState();
			} else {
				this.saveState();
			}

			if (reachedEnd) break;
			page += batchSize;
		}
	}

	private recordPlay(play: BeatmapScore): void {
		const hash = play.hash ? String(play.hash).toLowerCase() : '';
		const prevBest = this.bestScores.get(hash);
		// The same row again with a new best: it is already counted
		const improved = prevBest?.id === play.id;

		if (improved) this.aggregateImprovement(play, prevBest);
		else this.aggregatePlay(play);

		if (!hash) return;

		if (prevBest && !improved) {
			this.stats.duplicateHashes = (this.stats.duplicateHashes || 0) + 1;
		}

		this.keepBest(hash, play, prevBest);
	}

	private keepBest(hash: string, play: BeatmapScore, prevBest?: BestScoreSummary): void {
		if (!prevBest || play.score > prevBest.score) {
			this.bestScores.set(hash, this.summarize(play, prevBest));
			this.bestPlayByHash.set(hash, play);
			// A new personal best score may have claimed #1 on this map
			this.checkedHashes.delete(hash);
		} else if ((play.pp ?? 0) > prevBest.pp) {
			this.bestScores.set(hash, { ...prevBest, pp: play.pp });
		}
	}

	private summarize(play: BeatmapScore, prevBest?: BestScoreSummary): BestScoreSummary {
		const parsedMods = Array.isArray(play.mods)
			? playUtils.normalizeModKey(playUtils.parseModsArray(play.mods).join(''))
			: undefined;
		return {
			score: play.score,
			pp: play.pp ?? prevBest?.pp ?? 0,
			mark: play.mark || prevBest?.mark || 'S',
			id: play.id,
			filename: play.filename || prevBest?.filename,
			date: play.date ?? prevBest?.date,
			accuracy: play.accuracy ?? prevBest?.accuracy,
			combo: play.combo ?? prevBest?.combo,
			mods: parsedMods
		};
	}

	private collectMergedTimelinePlays(top50Plays: Play[]): RawPpPlay[] {
		const mergedPlays: RawPpPlay[] = [...this.rawPpPlays];
		const bestRecordedPp = new SvelteMap<string, number>();

		for (const entry of mergedPlays) {
			const h = entry.hash.toLowerCase();
			if (entry.pp > (bestRecordedPp.get(h) ?? 0)) {
				bestRecordedPp.set(h, entry.pp);
			}
		}

		const addIfHigher = (entry: RawPpPlay) => {
			const h = entry.hash.toLowerCase().trim();
			if (entry.pp > (bestRecordedPp.get(h) ?? 0)) {
				mergedPlays.push(entry);
				bestRecordedPp.set(h, entry.pp);
			}
		};

		for (const ppEntry of this.topPpPlays) {
			addIfHigher(ppEntry);
		}

		for (const topPlay of top50Plays) {
			if (!topPlay.MapPP || !topPlay.PlayedDate || !topPlay.Hash) continue;
			addIfHigher({
				hash: String(topPlay.Hash).toLowerCase().trim(),
				date: Math.floor(Date.parse(topPlay.PlayedDate) / 1000),
				pp: topPlay.MapPP
			});
		}

		return mergedPlays;
	}

	private buildPPTimeline(top50Plays: Play[]): void {
		const mergedPlays = this.collectMergedTimelinePlays(top50Plays);
		if (mergedPlays.length === 0) return;

		mergedPlays.sort((a, b) => a.date - b.date);
		this.stats.ppTimeline = [];

		const bestPlays = new SvelteMap<string, number>();
		let currentMonthStr = '';

		for (const play of mergedPlays) {
			const playMonth = new SvelteDate(play.date * 1000).toISOString().slice(0, 7);
			if (currentMonthStr !== '' && currentMonthStr !== playMonth) {
				this.pushTimelineMonth(currentMonthStr, bestPlays);
			}
			currentMonthStr = playMonth;

			const normalizedHash = String(play.hash).toLowerCase().trim();
			if (play.pp > (bestPlays.get(normalizedHash) || 0)) {
				bestPlays.set(normalizedHash, play.pp);
			}
		}

		if (currentMonthStr !== '') {
			this.pushTimelineMonth(currentMonthStr, bestPlays);
		}
	}

	private pushTimelineMonth(monthStr: string, bestPlays: SvelteMap<string, number>): void {
		const monthUnix = Date.parse(`${monthStr}-01T00:00:00Z`) / 1000;
		this.stats.ppTimeline.push({
			date: monthUnix,
			cumulativePp: playUtils.calculateTotalPP(Array.from(bestPlays.values()))
		});
	}

	private async verifyFirstPlaces(signal: AbortSignal, rankedOnly: boolean): Promise<void> {
		this.status = 'scanning_firsts';

		const candidates = this.unverifiedCandidates(rankedOnly);

		const existingFirstHashes = new SvelteSet(
			this.stats.firstPlaces.map((fp) => fp.Hash?.toLowerCase()).filter((h): h is string => !!h)
		);

		const staleFirstHashesToVerify = await this.recheckFirstPlaces(existingFirstHashes, signal);

		this.hashesTotal = this.checkedHashes.size + candidates.length;
		this.hashesChecked = this.checkedHashes.size;
		this.saveState();

		if (candidates.length === 0 && staleFirstHashesToVerify.length === 0) return;

		const pruned =
			candidates.length > 0
				? await this.pruneCandidates(candidates, signal)
				: { confirmed: [], skipped: [], toVerify: [] };

		for (const skippedHash of pruned.skipped) {
			this.checkedHashes.add(skippedHash);
			this.prunedCount++;
			this.hashesChecked++;
		}

		await this.addConfirmedFirsts(pruned.confirmed, existingFirstHashes, signal);

		this.saveState();

		const toVerify = [...staleFirstHashesToVerify, ...pruned.toVerify];
		await this.verifyInBatches(this.likeliestFirst(toVerify), signal, existingFirstHashes);
	}

	private unverifiedCandidates(rankedOnly: boolean): { hash: string; bestScore: number }[] {
		const candidates: { hash: string; bestScore: number }[] = [];
		for (const [hash, summary] of this.bestScores.entries()) {
			if (this.checkedHashes.has(hash)) continue;
			if (rankedOnly && summary.pp <= 0) continue;
			candidates.push({ hash, bestScore: summary.score });
		}
		return candidates;
	}

	/** Returns the previously verified #1s which have to be checked again. */
	private async recheckFirstPlaces(
		existingFirstHashes: SvelteSet<string>,
		signal: AbortSignal
	): Promise<string[]> {
		// Re-check previously verified #1s via shared leader cache so sniped #1s are evicted
		const existingFirstToRecheck: { hash: string; bestScore: number }[] = [];
		for (const fp of this.stats.firstPlaces) {
			const h = fp.Hash?.toLowerCase();
			if (!h || !this.checkedHashes.has(h)) continue;
			const bestScore = this.bestScores.get(h)?.score ?? fp.MapScore ?? 0;
			existingFirstToRecheck.push({ hash: h, bestScore });
		}

		if (existingFirstToRecheck.length === 0) return [];

		const recheck = await this.pruneCandidates(existingFirstToRecheck, signal);
		if (recheck.skipped.length > 0) {
			const snipedSet = new SvelteSet(recheck.skipped);
			this.stats.firstPlaces = this.stats.firstPlaces.filter(
				(fp) => !snipedSet.has(fp.Hash?.toLowerCase() ?? '')
			);
			for (const sniped of recheck.skipped) {
				existingFirstHashes.delete(sniped);
			}
		}
		return recheck.toVerify;
	}

	private async addConfirmedFirsts(
		confirmed: string[],
		existingFirstHashes: SvelteSet<string>,
		signal: AbortSignal
	): Promise<void> {
		for (const confirmedHash of confirmed) {
			if (signal.aborted) break;
			this.checkedHashes.add(confirmedHash);
			this.prunedCount++;
			this.hashesChecked++;
			if (!existingFirstHashes.has(confirmedHash)) {
				const localBest = this.bestPlayByHash.get(confirmedHash);
				let resolvedPlay = localBest
					? this.mapBeatmapScoreToApiPlay(localBest)
					: this.buildApiPlayFromSummary(confirmedHash, this.bestScores.get(confirmedHash));
				if (!resolvedPlay) {
					try {
						resolvedPlay = await this.fetchFirstPlayFallback(confirmedHash, signal);
					} catch (err) {
						if (signal.aborted) throw err;
						console.warn(`Failed to fetch confirmed #1 play for ${confirmedHash}`, err);
					}
				}
				if (resolvedPlay) {
					this.stats.firstPlaces.push(resolvedPlay);
					existingFirstHashes.add(confirmedHash);
				}
			}
		}
	}

	private likeliestFirst(hashes: string[]): string[] {
		return [...hashes].sort((a, b) => {
			const sa = this.bestScores.get(a);
			const sb = this.bestScores.get(b);
			const gradeDiff = gradePriority(sb?.mark ?? '') - gradePriority(sa?.mark ?? '');
			if (gradeDiff !== 0) return gradeDiff;
			const ppDiff = (sb?.pp ?? 0) - (sa?.pp ?? 0);
			if (ppDiff !== 0) return ppDiff;
			return (sb?.score ?? 0) - (sa?.score ?? 0);
		});
	}

	private async verifyInBatches(
		toVerify: string[],
		signal: AbortSignal,
		existingFirstHashes: SvelteSet<string>
	): Promise<void> {
		const leaderBuffer: LeaderBufferEntry[] = [];
		let idx = 0;

		while (idx < toVerify.length) {
			if (signal.aborted) break;

			const limiter = this.rateLimiters['game-leaderboard'];
			const batchSize =
				Date.now() >= limiter.nextRequestTime && limiter.remaining > 4
					? Math.min(3, toVerify.length - idx)
					: 1;
			const batch = toVerify.slice(idx, idx + batchSize);
			idx += batch.length;

			await Promise.all(
				batch.map((hash) => this.verifySingleHash(hash, signal, existingFirstHashes, leaderBuffer))
			);

			if (leaderBuffer.length >= 20) {
				const toFlush = leaderBuffer.splice(0, leaderBuffer.length);
				void this.flushLeaders(toFlush);
			}

			this.saveState();
		}

		if (leaderBuffer.length > 0) {
			await this.flushLeaders(leaderBuffer);
		}
	}

	private async verifySingleHash(
		hash: string,
		signal: AbortSignal,
		existingFirstHashes: SvelteSet<string>,
		leaderBuffer: LeaderBufferEntry[]
	): Promise<void> {
		const wasAlreadyChecked = this.checkedHashes.has(hash);
		try {
			const res = await this.fetchWithRateLimit(
				`${GAME_API_BASE_URL}/leaderboard/?hash=${encodeURIComponent(hash)}&type=score`,
				'game-leaderboard',
				signal
			);
			const leaderboard: GameLeaderboardResponse = await res.json();
			const top = Array.isArray(leaderboard.Top50Plays) ? leaderboard.Top50Plays[0] : null;

			if (top) {
				await this.applyLeader(hash, top, signal, existingFirstHashes, leaderBuffer);
			}

			this.checkedHashes.add(hash);
		} catch (err) {
			console.error(`Failed to check hash ${hash}`, err);
		} finally {
			if (!wasAlreadyChecked) this.hashesChecked++;
		}
	}

	private async applyLeader(
		hash: string,
		top: NonNullable<GameLeaderboardResponse['Top50Plays']>[number],
		signal: AbortSignal,
		existingFirstHashes: SvelteSet<string>,
		leaderBuffer: LeaderBufferEntry[]
	): Promise<void> {
		const bestSummary = this.bestScores.get(hash);
		const localBest = this.bestPlayByHash.get(hash);
		const isFirst =
			(localBest && top.ScoreId === localBest.id) ||
			(bestSummary?.id !== undefined && top.ScoreId === bestSummary.id);

		leaderBuffer.push({
			hash,
			topUid: isFirst ? this.uid : null,
			topUsername: top.Username ?? null,
			topScore: top.MapTotalScore ?? 0,
			topPp: top.MapPP ?? null,
			topScoreId: top.ScoreId ?? null
		});

		if (isFirst && !existingFirstHashes.has(hash)) {
			await this.addFirstPlace(hash, top.Mods, signal, existingFirstHashes);
		} else if (!isFirst && existingFirstHashes.has(hash)) {
			this.stats.firstPlaces = this.stats.firstPlaces.filter(
				(fp) => fp.Hash?.toLowerCase() !== hash
			);
			existingFirstHashes.delete(hash);
		}
	}

	private async addFirstPlace(
		hash: string,
		topMods: unknown,
		signal: AbortSignal,
		existingFirstHashes: SvelteSet<string>
	): Promise<void> {
		const localBest = this.bestPlayByHash.get(hash);
		const resolvedPlay = localBest
			? this.mapBeatmapScoreToApiPlay(localBest)
			: (this.buildApiPlayFromSummary(hash, this.bestScores.get(hash)) ??
				(await this.fetchFirstPlayFallback(hash, signal)));
		if (!resolvedPlay) return;
		// The game leaderboard knows the mods that score-search leaves out
		if (resolvedPlay.Mods.length === 0 && Array.isArray(topMods)) {
			resolvedPlay.Mods = topMods.length ? (topMods as ApiPlay['Mods']) : ['NM'];
		}
		this.stats.firstPlaces.push(resolvedPlay);
		existingFirstHashes.add(hash);
	}

	private async fetchSingleBestScore(
		hash: string,
		signal: AbortSignal
	): Promise<BeatmapScore | null> {
		const res = await this.fetchWithRateLimit(
			`${API_BASE_URL}/score-search?uid=${this.uid}&hash=${encodeURIComponent(hash)}&order=score&page=0`,
			'score-search',
			signal
		);
		const scores: BeatmapScore[] = await res.json();
		return Array.isArray(scores) ? (scores[0] ?? null) : null;
	}

	private async pruneCandidates(
		candidates: { hash: string; bestScore: number }[],
		signal: AbortSignal
	): Promise<PruneFirstsResponse> {
		if (typeof fetch === 'undefined' || candidates.length === 0) {
			return { confirmed: [], skipped: [], toVerify: candidates.map((c) => c.hash) };
		}

		// Chunk below pruneFirstsBodySchema's 10,000 item limit
		const CHUNK_SIZE = 5_000;
		const confirmed: string[] = [];
		const skipped: string[] = [];
		const toVerify: string[] = [];

		for (let i = 0; i < candidates.length; i += CHUNK_SIZE) {
			const chunk = candidates.slice(i, i + CHUNK_SIZE);
			try {
				const res = await fetch('/api/analytics/prune-firsts', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ uid: this.uid, candidates: chunk }),
					signal
				});
				if (!res.ok) {
					toVerify.push(...chunk.map((c) => c.hash));
					continue;
				}
				const data = (await res.json()) as PruneFirstsResponse;
				confirmed.push(...data.confirmed);
				skipped.push(...data.skipped);
				toVerify.push(...data.toVerify);
			} catch {
				toVerify.push(...chunk.map((c) => c.hash));
			}
		}

		return { confirmed, skipped, toVerify };
	}

	private async flushLeaders(leaders: LeaderBufferEntry[]): Promise<void> {
		if (typeof fetch === 'undefined' || leaders.length === 0) return;

		try {
			await fetch('/api/analytics/leaders', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ leaders })
			});
		} catch (err) {
			console.warn('Failed to share beatmap leaders', err);
		}
	}

	/** One upload at a time, so that an older one never lands after a newer one. */
	private saveSharedState(): Promise<void> {
		this.sharedSave = this.sharedSave.then(() => this.uploadSharedState());
		return this.sharedSave;
	}

	private async uploadSharedState(): Promise<void> {
		if (typeof fetch === 'undefined' || this.stats.playCount === 0) return;

		const json = JSON.stringify({
			mode: this.mode,
			stats: $state.snapshot(this.stats),
			lastScoreId: this.lastScoreId,
			pagesFetched: this.pagesFetched,
			hashesTotal: this.hashesTotal,
			hashesChecked: this.hashesChecked,
			checkedHashes: Array.from(this.checkedHashes),
			rawPpPlays: this.rawPpPlays,
			bestScores: Object.fromEntries(this.bestScores.entries()),
			lastUpdated: Math.floor(Date.now() / 1000)
		});
		const url = `/api/users/${encodeURIComponent(String(this.uid))}/analytics`;
		this.uploadFailed = !(await uploadSnapshot(url, json));
		if (this.uploadFailed) console.warn('Failed to persist shared analytics snapshot');
	}

	private buildApiPlayFromSummary(hash: string, summary?: BestScoreSummary): ApiPlay | null {
		if (!summary?.filename) return null;

		return {
			Hash: hash,
			Filename: summary.filename,
			MapAccuracy: summary.accuracy ?? 0,
			MapBad: 0,
			MapCombo: summary.combo ?? 0,
			MapGeki: 0,
			MapGood: 0,
			MapKatu: 0,
			MapMiss: 0,
			MapPP: summary.pp,
			MapPerfect: 0,
			MapRank: summary.mark || 'S',
			MapScore: summary.score,
			Mods: summary.mods ? [playUtils.normalizeModKey(summary.mods)] : [],
			PlayedDate: summary.date ? new SvelteDate(summary.date * 1000).toISOString() : '',
			ScoreId: summary.id ?? 0,
			SliderEndHit: 0,
			SliderHeadHit: 0,
			SliderRepeatHit: 0,
			SliderTickHit: 0
		};
	}

	private async fetchFirstPlayFallback(hash: string, signal: AbortSignal): Promise<ApiPlay | null> {
		const score = await this.fetchSingleBestScore(hash, signal);
		return score ? this.mapBeatmapScoreToApiPlay(score) : null;
	}

	private mapBeatmapScoreToApiPlay(top: BeatmapScore): ApiPlay {
		const {
			hash = '',
			filename = '',
			accuracy = 0,
			bad = 0,
			combo = 0,
			geki = 0,
			good = 0,
			katu = 0,
			miss = 0,
			pp = 0,
			perfect = 0,
			mark,
			score = 0,
			mods,
			date,
			id = 0,
			sliderEndHit = 0,
			sliderHeadHit = 0,
			sliderRepeatHit = 0,
			sliderTickHit = 0
		} = top;

		return {
			Hash: hash,
			Filename: filename,
			MapAccuracy: accuracy,
			MapBad: bad,
			MapCombo: combo,
			MapGeki: geki,
			MapGood: good,
			MapKatu: katu,
			MapMiss: miss,
			MapPP: pp,
			MapPerfect: perfect,
			MapRank: mark || 'S',
			MapScore: score,
			// `[]` when score-search did not say: never claim "no mod" for those
			Mods: Array.isArray(mods) ? (mods.length > 0 ? mods : ['NM']) : [],
			PlayedDate: date ? new SvelteDate(date * 1000).toISOString() : '',
			ScoreId: id,
			SliderEndHit: sliderEndHit,
			SliderHeadHit: sliderHeadHit,
			SliderRepeatHit: sliderRepeatHit,
			SliderTickHit: sliderTickHit
		};
	}

	private handleScanError(err: unknown): void {
		if (err instanceof Error && err.name === 'AbortError') {
			this.status = 'idle';
		} else {
			this.status = 'failed';
			this.error = err instanceof Error ? err.message : 'Unknown error';
		}
	}

	private aggregatePlay(play: BeatmapScore): void {
		this.stats.playCount++;

		this.aggregateGrade(play.mark);
		this.aggregateRecords(play);
		this.aggregateHits(play);
		this.aggregateModsAndPP(play);
		this.aggregateTimeline(play.date);
		this.aggregateMetadata(play.filename);
	}

	/** Totals of hits and plays stay as they were: the replaced score's share is not known. */
	private aggregateImprovement(play: BeatmapScore, previous: BestScoreSummary): void {
		if (this.stats.grades[previous.mark]) this.stats.grades[previous.mark]--;
		this.aggregateGrade(play.mark);
		this.aggregateRecords(play);
		// The row moves to its new mods: counting it twice would hide a partial breakdown
		if (Array.isArray(play.mods)) this.removeFromModStats(previous);
		this.aggregateModsAndPP(play);
	}

	private aggregateGrade(mark: string): void {
		if (this.stats.grades[mark] !== undefined) {
			this.stats.grades[mark]++;
		}
	}

	private aggregateRecords(play: BeatmapScore): void {
		if (play.combo > this.stats.maxCombo) {
			this.stats.maxCombo = play.combo;
			this.stats.maxComboPlay = play;
		}

		if (play.score != null) {
			if (!this.stats.highestScore || play.score > (this.stats.highestScore.score || 0)) {
				this.stats.highestScore = play;
			}
		}
	}

	private aggregateHits(play: BeatmapScore): void {
		this.stats.hits.perfect += play.perfect || 0;
		this.stats.hits.geki += play.geki || 0;
		this.stats.hits.good += play.good || 0;
		this.stats.hits.katu += play.katu || 0;
		this.stats.hits.bad += play.bad || 0;
		this.stats.hits.miss += play.miss || 0;
	}

	private removeFromModStats({ mods, pp }: BestScoreSummary): void {
		if (mods === undefined) return;
		const key = playUtils.normalizeModKey(mods);
		const bucket = this.stats.mods[key];
		if (!bucket) return;

		bucket.count--;
		if (pp > 0 && bucket.ppCount > 0) {
			bucket.ppCount--;
			bucket.totalPp -= pp;
			bucket.avgPp = bucket.ppCount ? bucket.totalPp / bucket.ppCount : 0;
		}
		if (bucket.count <= 0) delete this.stats.mods[key];
	}

	private aggregateModsAndPP(play: BeatmapScore): void {
		const hasModsField = Array.isArray(play.mods);
		if (hasModsField) {
			const modKey = playUtils.normalizeModKey(playUtils.parseModsArray(play.mods).join(''));

			if (!this.stats.mods[modKey]) {
				this.stats.mods[modKey] = { count: 0, ppCount: 0, totalPp: 0, avgPp: 0 };
			}

			const modStats = this.stats.mods[modKey];
			modStats.count++;

			if (play.pp && play.pp > 0) {
				modStats.ppCount++;
				modStats.totalPp += play.pp;
				modStats.avgPp = modStats.totalPp / modStats.ppCount;
			}
		}

		if (play.pp && play.pp > 0 && play.date && play.hash) {
			this.rawPpPlays.push({
				hash: String(play.hash).toLowerCase(),
				date: play.date,
				pp: play.pp
			});
		}
	}

	private aggregateTimeline(date?: number): void {
		if (!date) return;
		const month = new SvelteDate(date * 1000).toISOString().slice(0, 7);
		this.stats.timeline[month] = (this.stats.timeline[month] || 0) + 1;
	}

	private aggregateMetadata(filename?: string): void {
		if (!filename) return;

		const { songArtist, mapper } = convertTitleToBeatmapMetadata(filename);

		if (songArtist.trim()) {
			this.stats.artists[songArtist] = (this.stats.artists[songArtist] || 0) + 1;
		}
		if (mapper.trim()) {
			this.stats.mappers[mapper] = (this.stats.mappers[mapper] || 0) + 1;
		}
	}

	private saveState(): void {
		const now = Math.floor(Date.now() / 1000);
		if (this.stats.playCount > 0) {
			this.lastUpdated = now;
		}

		untrack(() => {
			void saveToDB(this.uid, {
				mode: this.mode,
				stats: $state.snapshot(this.stats),
				lastScoreId: this.lastScoreId,
				pagesFetched: this.pagesFetched,
				hashesTotal: this.hashesTotal,
				hashesChecked: this.hashesChecked,
				checkedHashes: Array.from(this.checkedHashes),
				rawPpPlays: this.rawPpPlays,
				bestScores: Object.fromEntries(this.bestScores.entries()),
				status: this.status,
				lastUpdated: now
			});
		});
	}
}
