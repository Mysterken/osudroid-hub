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
}

export interface TournamentFact {
	slug: string;
	/** Unix seconds. */
	date: number;
	kind: 'player' | 'staff' | 'qualifier' | 'match';
	placementRank?: number;
	miss?: number;
}

export interface Facts {
	uid?: number;
	player?: PlayerFacts;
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

function holds(actual: unknown, { op, value }: Condition): boolean {
	if (actual === undefined) return false;
	if (op === 'in') return Array.isArray(value) && value.includes(actual as string);
	if (op === 'includes') {
		const wanted = Array.isArray(value) ? value : [String(value)];
		return Array.isArray(actual) && wanted.every((item) => actual.includes(item));
	}
	if (op === '==') return actual === value;
	if (typeof actual !== 'number' || typeof value !== 'number') return false;
	return op === '>=' ? actual >= value : actual <= value;
}

const monthDay = (unix: number) => new Date(unix * 1000).toISOString().slice(5, 10);

function scoreValue(score: ScoreFact, metric: string): unknown {
	if (metric === 'monthDay') return monthDay(score.date);
	return score[metric as keyof ScoreFact];
}

function tournamentTotals(facts: TournamentFact[]) {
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
		flawlessMatchScores: matches.filter((f) => f.miss === 0).length
	};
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
			return (
				firstScore(scores, (s) => rule.all.every((c) => holds(scoreValue(s, c.metric), c))) ?? null
			);
		case 'tournament': {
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
		case 'builtin':
			return applyBuiltin(rule, facts, scores) ?? null;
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
