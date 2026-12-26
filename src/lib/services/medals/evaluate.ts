import type { MedalDefinition, MedalRule } from '#lib/models/medal.ts';

export interface PlayerFacts {
	playcount?: number;
	rankedScore?: number;
	pp?: number;
	globalRank?: number;
	countryRank?: number;
	/** Percentage, 0-100. */
	accuracy?: number;
	accountAgeDays?: number;
	/** Unix seconds. */
	registeredAt?: number;
	daysSinceLogin?: number;
}

export interface ScoreFact {
	scoreId: number;
	/** Unix seconds. */
	date: number;
	combo?: number;
	score?: number;
	pp?: number;
	accuracy?: number;
	miss?: number;
	grade?: string;
	/** `undefined` when the source does not say which mods were used. */
	mods?: string[];
	speed?: number;
	mapRank?: number;
	perfect?: number;
	good?: number;
	bad?: number;
	/** MD5 of the map. */
	map?: string;
	/** "Artist - Title (Mapper) [Difficulty]". */
	filename?: string;
	/** Listed among the player's recent plays. */
	recent?: boolean;
}

/** A qualifying score counting towards a `collect` medal. */
export interface Sighting {
	id: string;
	map: string;
	/** The value that must be shared across maps, or 0. */
	value: number;
	date: number;
	scoreId: number;
}

export interface TournamentFact {
	slug: string;
	/** Unix seconds. */
	date: number;
	kind: 'player' | 'staff' | 'qualifier' | 'match';
	placementRank?: number;
	miss?: number;
	/** A match score set in a qualifiers lobby. */
	inQualifiers?: boolean;
}

export interface Facts {
	uid?: number;
	player?: PlayerFacts;
	/** Unix seconds. */
	account?: { registeredAt?: number; lastLoginAt?: number };
	scores?: ScoreFact[];
	tournament?: TournamentFact[];
}

export interface Award {
	id: string;
	/** Unix seconds; absent when the data does not say when it happened. */
	achievedAt?: number;
	scoreId?: number;
}

type Condition = Extract<MedalRule, { type: 'score' | 'player' | 'tournament' }>['all'][number];
type ScoreCondition = Extract<MedalRule, { type: 'score' }>['all'][number];
type MaxCombos = Record<string, number>;

/** Markers upstream lists among the mods that do not change how a map plays. */
const notAMod = /^RV\d+$/;

function holds(actual: unknown, { op, value }: Condition): boolean {
	if (actual === undefined) return false;
	if (op === 'in') return Array.isArray(value) && value.includes(actual as string);
	if (op === '==') return actual === value;
	if (op === '>=' || op === '<=') {
		if (typeof actual !== 'number' || typeof value !== 'number') return false;
		return op === '>=' ? actual >= value : actual <= value;
	}
	const wanted = Array.isArray(value) ? value : [String(value)];
	if (typeof actual === 'string') {
		const text = actual.toLowerCase();
		return op === 'includes' && wanted.every((part) => text.includes(part.toLowerCase()));
	}
	if (!Array.isArray(actual)) return false;
	const has = (item: string) => actual.includes(item);
	switch (op) {
		case 'includes':
			return wanted.every(has);
		case 'any':
			return wanted.some(has);
		case 'excludes':
			return !wanted.some(has);
		case 'only': {
			const mods = actual.filter((mod) => !notAMod.test(String(mod)));
			return mods.length === wanted.length && wanted.every(has);
		}
	}
}

const monthDay = (unix: number) => new Date(unix * 1000).toISOString().slice(5, 10);

function nameParts(filename = '') {
	const match = /^(.+?) - (.+) \((.+?)\) \[(.*)\]$/.exec(filename);
	if (!match) return {};
	const [, artist, title, mapper, difficulty] = match;
	return { artist, title, mapper, difficulty, name: `${artist} - ${title}` };
}

/** How fast the map was played once every speed mod is counted. */
function playRate({ mods, speed = 1 }: ScoreFact): number | undefined {
	if (!mods) return undefined;
	const doubleTime = mods.includes('DT') || mods.includes('NC') ? 1.5 : 1;
	const halfTime = mods.includes('HT') ? 0.75 : 1;
	return Math.round(speed * doubleTime * halfTime * 10_000) / 10_000;
}

function scoreValue(score: ScoreFact, metric: string, maxCombo?: MaxCombos): unknown {
	switch (metric) {
		case 'monthDay':
			return monthDay(score.date);
		case 'rate':
			return playRate(score);
		case 'minute':
			return new Date(score.date * 1000).getUTCMinutes();
		case 'accuracyTail':
			// The last digit before the point and both decimals: 93.45% gives 345
			return score.accuracy === undefined ? undefined : Math.round(score.accuracy * 100) % 1000;
		case 'comboShort': {
			const max = score.map ? maxCombo?.[score.map] : undefined;
			return max === undefined || score.combo === undefined ? undefined : max - score.combo;
		}
		case 'artist':
		case 'title':
		case 'mapper':
		case 'difficulty':
		case 'name':
			return nameParts(score.filename)[metric];
		default:
			return score[metric as keyof ScoreFact];
	}
}

const meets = (score: ScoreFact, all: ScoreCondition[], maxCombo?: MaxCombos) =>
	all.every((c) => holds(scoreValue(score, c.metric, maxCombo), c));

export function tournamentTotals(facts: TournamentFact[]) {
	const slugs = (keep: (f: TournamentFact) => boolean) =>
		new Set(facts.filter(keep).map((f) => f.slug)).size;
	const ranks = facts.flatMap((f) => (f.kind === 'player' ? (f.placementRank ?? []) : []));
	const matches = facts.filter((f) => f.kind === 'match');
	return {
		editions: slugs((f) => f.kind === 'player'),
		wins: slugs((f) => f.kind === 'player' && f.placementRank === 1),
		podiums: slugs((f) => f.kind === 'player' && (f.placementRank ?? Infinity) <= 3),
		bestPlacement: ranks.length ? Math.min(...ranks) : undefined,
		staffed: slugs((f) => f.kind === 'staff'),
		qualifiers: slugs((f) => f.kind === 'qualifier'),
		matchScores: matches.length,
		// A qualifiers lobby is not a match between sides, so a clean map there does not count
		flawlessMatchScores: matches.filter((f) => f.miss === 0 && !f.inQualifiers).length
	};
}

export function yearsAfter(unix: number, years: number): number {
	const date = new Date(unix * 1000);
	date.setUTCFullYear(date.getUTCFullYear() + years);
	return Math.floor(date.getTime() / 1000);
}

/** The earliest score satisfying `matches`, as an award. */
function firstScore(scores: ScoreFact[], matches: (s: ScoreFact) => boolean) {
	const found = scores.find(matches);
	return found && { achievedAt: found.date, scoreId: found.scoreId };
}

function sameDigits(value: number): boolean {
	return /^(\d)\1+$/.test(String(value));
}

function applyRule(rule: MedalRule, facts: Facts, scores: ScoreFact[]): Omit<Award, 'id'> | null {
	switch (rule.type) {
		case 'player': {
			const player = facts.player;
			if (!player) return null;
			return rule.all.every((c) => holds(player[c.metric], c)) ? {} : null;
		}
		case 'score':
			return firstScore(scores, (s) => meets(s, rule.all, rule.maxCombo)) ?? null;
		case 'sequence': {
			let step = 0;
			const last = scores.find((s) => meets(s, rule.steps[step]) && ++step === rule.steps.length);
			return last ? { achievedAt: last.date, scoreId: last.scoreId } : null;
		}
		case 'streak':
			return applyStreak(rule, scores) ?? null;
		case 'gap':
			return applyGap(rule, facts, scores);
		case 'tenure':
			return applyTenure(rule, facts, scores);
		// Needs what earlier visits saw: see `collectSightings` and `completeCollection`
		case 'collect':
		case 'sets':
			return null;
		case 'tournament':
			return applyTournament(rule, facts);
		case 'builtin':
			return applyBuiltin(rule, facts, scores) ?? null;
	}
}

function applyGap(
	rule: Extract<MedalRule, { type: 'gap' }>,
	facts: Facts,
	scores: ScoreFact[]
): Omit<Award, 'id'> | null {
	if ((facts.player?.playcount ?? 0) < rule.minPlaycount) return null;
	const recent = scores.filter((s) => s.recent);
	const back = recent.find((s, i) => i > 0 && s.date - recent[i - 1].date >= rule.days * 86400);
	return back ? { achievedAt: back.date, scoreId: back.scoreId } : null;
}

function applyTenure(
	rule: Extract<MedalRule, { type: 'tenure' }>,
	facts: Facts,
	scores: ScoreFact[]
): Omit<Award, 'id'> | null {
	const { registeredAt, lastLoginAt } = facts.account ?? {};
	if (registeredAt === undefined) return null;
	const from = yearsAfter(registeredAt, rule.years);
	const play = scores.find((s) => s.date >= from);
	const login = lastLoginAt !== undefined && lastLoginAt >= from ? lastLoginAt : undefined;
	if (login !== undefined && !(play && play.date <= login)) return { achievedAt: login };
	return play ? { achievedAt: play.date, scoreId: play.scoreId } : null;
}

function applyTournament(
	rule: Extract<MedalRule, { type: 'tournament' }>,
	facts: Facts
): Omit<Award, 'id'> | null {
	// The date is that of the record which first made every condition true
	const records = [...(facts.tournament ?? [])].sort((a, b) => a.date - b.date);
	for (let end = 1; end <= records.length; end++) {
		const totals = tournamentTotals(records.slice(0, end));
		if (rule.all.every((c) => holds(totals[c.metric], c))) {
			return { achievedAt: records[end - 1].date };
		}
	}
	return null;
}

function applyStreak(
	rule: Extract<MedalRule, { type: 'streak' }>,
	scores: ScoreFact[]
): Omit<Award, 'id'> | undefined {
	let run: string[] = [];
	let current: string | undefined;
	for (const score of scores.filter((s) => s.recent)) {
		const parts = nameParts(score.filename);
		const by = parts[rule.same];
		const song = parts.name ?? '';
		if (by === undefined) run = [];
		else if (by !== current || run.includes(song)) run = [song];
		else run.push(song);
		current = by;
		if (run.length >= rule.count) return { achievedAt: score.date, scoreId: score.scoreId };
	}
}

function applyBuiltin(
	rule: Extract<MedalRule, { type: 'builtin' }>,
	facts: Facts,
	scores: ScoreFact[]
): Omit<Award, 'id'> | undefined {
	switch (rule.check) {
		case 'combo-matches-uid': {
			if (facts.uid === undefined) return undefined;
			const target = facts.uid % 1000 || 1000;
			return firstScore(scores, (s) => s.combo === target);
		}
		case 'registration-anniversary': {
			const registered = facts.player?.registeredAt;
			if (registered === undefined) return undefined;
			const year = (unix: number) => new Date(unix * 1000).getUTCFullYear();
			return firstScore(
				scores,
				(s) => monthDay(s.date) === monthDay(registered) && year(s.date) > year(registered)
			);
		}
		case 'palindrome-score':
			return firstScore(scores, (s) => {
				const digits = String(s.score ?? 0);
				return (s.score ?? 0) >= rule.params.min && digits === [...digits].reverse().join('');
			});
		case 'repeated-digits':
			return firstScore(
				scores,
				(s) => (s.score ?? 0) >= rule.params.min && sameDigits(s.score ?? 0)
			);
		case 'equal-hits':
			return firstScore(
				scores,
				(s) => (s.perfect ?? 0) >= rule.params.min && s.perfect === s.good && s.good === s.bad
			);
		case 'grades-in-window': {
			const { grades, count, hours } = rule.params;
			const hits = scores.filter((s) => s.grade && grades.includes(s.grade));
			const last = hits.find(
				(s, i) => i >= count - 1 && s.date - hits[i - count + 1].date <= hours * 3600
			);
			return last && { achievedAt: last.date, scoreId: last.scoreId };
		}
	}
}

/** Which of `medals` the given facts prove. Missing facts never award anything. */
export function evaluateMedals(medals: MedalDefinition[], facts: Facts): Award[] {
	const scores = [...(facts.scores ?? [])].sort((a, b) => a.date - b.date);
	return medals.flatMap((medal) => {
		const award = applyRule(medal.rule, facts, scores);
		return award ? [{ id: medal.id, ...award }] : [];
	});
}

/** The scores among `facts` that count towards a `collect` medal. */
export function collectSightings(medals: MedalDefinition[], facts: Facts): Sighting[] {
	return medals.flatMap(({ id, rule }) => {
		if (rule.type === 'sets') {
			const wanted = new Set(rule.sets.flat());
			return (facts.scores ?? []).flatMap(({ map, date, scoreId }) =>
				map && wanted.has(map) ? [{ id, map, value: 0, date, scoreId }] : []
			);
		}
		if (rule.type !== 'collect') return [];
		return (facts.scores ?? []).flatMap((score) => {
			const shared = rule.equal ? score[rule.equal] : 0;
			if (!score.map || shared === undefined || !meets(score, rule.all)) return [];
			const { map, date, scoreId } = score;
			return [{ id, map, value: Math.round(shared * 100), date, scoreId }];
		});
	});
}

/** For each set, the earliest date one of its maps was seen with; `undefined` when none was. */
export function setDates(sets: string[][], seen: Array<{ map: string; date: number }>) {
	const earliest = new Map<string, number>();
	for (const { map, date } of seen) earliest.set(map, Math.min(date, earliest.get(map) ?? date));
	return sets.map((maps) => {
		const dates = maps.flatMap((map) => earliest.get(map) ?? []);
		return dates.length ? Math.min(...dates) : undefined;
	});
}

/** The award for a medal collected over several visits, once enough maps have been seen. */
export function completeCollection(medal: MedalDefinition, seen: Sighting[]): Award | undefined {
	const { rule, id } = medal;
	if (rule.type === 'sets') {
		const dates = setDates(rule.sets, seen);
		return dates.every((date) => date !== undefined)
			? { id, achievedAt: Math.max(...(dates as number[])) }
			: undefined;
	}
	if (rule.type !== 'collect') return undefined;
	const groups = new Map<number, Map<string, number>>();
	for (const { map, value, date } of [...seen].sort((a, b) => a.date - b.date)) {
		const maps = groups.get(value) ?? new Map<string, number>();
		groups.set(value, maps);
		if (maps.has(map)) continue;
		maps.set(map, date);
		if (maps.size >= rule.count) return { id, achievedAt: date };
	}
}
