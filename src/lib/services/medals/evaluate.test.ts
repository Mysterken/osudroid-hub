import { describe, expect, it } from 'vitest';
import type { MedalDefinition } from '#lib/models/medal.ts';
import {
	collectSightings,
	completeCollection,
	evaluateMedals,
	type ScoreFact
} from './evaluate.ts';

function medal(id: string, rule: MedalDefinition['rule']): MedalDefinition {
	const text = { en: id, fr: id };
	return { id, category: 'c', name: text, description: text, secret: false, rule };
}

const score = (over: Partial<ScoreFact> = {}): ScoreFact => ({
	scoreId: 1,
	date: 1_700_000_000,
	combo: 100,
	...over
});

describe('evaluateMedals', () => {
	it('awards a player rule when every condition holds, without a date', () => {
		const rule = {
			type: 'player' as const,
			all: [{ metric: 'playcount' as const, op: '>=' as const, value: 10 }]
		};
		expect(evaluateMedals([medal('a', rule)], { player: { playcount: 10 } })).toEqual([
			{ id: 'a' }
		]);
		expect(evaluateMedals([medal('a', rule)], { player: { playcount: 9 } })).toEqual([]);
	});

	it('never awards on a metric that is unknown', () => {
		const rule = {
			type: 'player' as const,
			all: [{ metric: 'globalRank' as const, op: '<=' as const, value: 100 }]
		};
		expect(evaluateMedals([medal('a', rule)], { player: { playcount: 1 } })).toEqual([]);
	});

	it('requires one score to satisfy all conditions and dates it from the earliest one', () => {
		const rule = {
			type: 'score' as const,
			all: [
				{ metric: 'combo' as const, op: '>=' as const, value: 50 },
				{ metric: 'mods' as const, op: 'includes' as const, value: ['HD', 'HR'] }
			]
		};
		const awards = evaluateMedals([medal('a', rule)], {
			scores: [
				score({ scoreId: 3, date: 300, mods: ['HD', 'HR'] }),
				score({ scoreId: 2, date: 200, mods: ['HR', 'HD', 'DT'] }),
				score({ scoreId: 1, date: 100, mods: ['HD'] }),
				score({ scoreId: 4, date: 50, mods: undefined })
			]
		});
		expect(awards).toEqual([{ id: 'a', achievedAt: 200, scoreId: 2 }]);
	});

	it('matches grades with "in"', () => {
		const rule = {
			type: 'score' as const,
			all: [{ metric: 'grade' as const, op: 'in' as const, value: ['X', 'XH'] }]
		};
		expect(evaluateMedals([medal('a', rule)], { scores: [score({ grade: 'S' })] })).toEqual([]);
		expect(evaluateMedals([medal('a', rule)], { scores: [score({ grade: 'XH' })] })).toHaveLength(
			1
		);
	});

	it('dates a tournament rule from the record that reached the threshold', () => {
		const rule = {
			type: 'tournament' as const,
			all: [{ metric: 'editions' as const, op: '>=' as const, value: 2 }]
		};
		const entry = (slug: string, date: number) => ({
			slug,
			date,
			kind: 'player' as const,
			placementRank: 8
		});
		expect(
			evaluateMedals([medal('a', rule)], { tournament: [entry('x-2', 200), entry('x-1', 100)] })
		).toEqual([{ id: 'a', achievedAt: 200 }]);
		expect(
			evaluateMedals([medal('a', rule)], { tournament: [entry('x-1', 100), entry('x-1', 100)] })
		).toEqual([]);
	});

	it('runs the built-in checks', () => {
		const builtin = (check: string, params?: Record<string, unknown>) =>
			medal(check, { type: 'builtin', check, params } as MedalDefinition['rule']);
		const ids = (defs: MedalDefinition[], scores: ScoreFact[], uid = 1234) =>
			evaluateMedals(defs, { uid, scores }).map((a) => a.id);

		expect(ids([builtin('combo-matches-uid')], [score({ combo: 234 })])).toEqual([
			'combo-matches-uid'
		]);
		expect(ids([builtin('combo-matches-uid')], [score({ combo: 1000 })], 5000)).toHaveLength(1);
		expect(ids([builtin('repeated-digits', { min: 1000 })], [score({ score: 7777 })])).toEqual([
			'repeated-digits'
		]);
		expect(ids([builtin('repeated-digits', { min: 1000 })], [score({ score: 7770 })])).toEqual([]);
		expect(
			ids(
				[builtin('equal-hits', { min: 2 })],
				[score({ perfect: 3, good: 3, bad: 3 }), score({ perfect: 1, good: 1, bad: 1 })]
			)
		).toEqual(['equal-hits']);

		const window = builtin('grades-in-window', { grades: ['S'], count: 3, hours: 12 });
		const s = (scoreId: number, hours: number) =>
			score({ scoreId, date: hours * 3600, grade: 'S' });
		expect(ids([window], [s(1, 0), s(2, 5), s(3, 13)])).toEqual([]);
		expect(evaluateMedals([window], { scores: [s(1, 0), s(2, 5), s(3, 10)] })).toEqual([
			{ id: 'grades-in-window', achievedAt: 36_000, scoreId: 3 }
		]);
	});
});

describe('tenure rules', () => {
	const at = (iso: string) => Date.parse(iso) / 1000;
	const rule = medal('m', { type: 'tenure', years: 2 });
	const account = { registeredAt: at('2018-03-01T12:00:00Z') };
	const run = (plays: string[], lastLogin?: string) =>
		evaluateMedals([rule], {
			account: { ...account, lastLoginAt: lastLogin ? at(lastLogin) : undefined },
			scores: plays.map((iso, i) => score({ scoreId: i + 1, date: at(iso) }))
		})[0]?.achievedAt;

	it('dates from the earliest activity known that long after registering', () => {
		expect(run(['2021-05-01T00:00:00Z', '2020-04-01T00:00:00Z'], '2022-01-01T00:00:00Z')).toBe(
			at('2020-04-01T00:00:00Z')
		);
		expect(run(['2019-01-01T00:00:00Z'], '2022-01-01T00:00:00Z')).toBe(at('2022-01-01T00:00:00Z'));
		expect(run(['2021-01-01T00:00:00Z'], '2020-06-01T00:00:00Z')).toBe(at('2020-06-01T00:00:00Z'));
	});

	it('needs evidence, not only the age of the account', () => {
		expect(run(['2020-03-01T11:59:59Z'], '2019-01-01T00:00:00Z')).toBeUndefined();
		expect(run([])).toBeUndefined();
		expect(evaluateMedals([rule], { scores: [score({})] })).toEqual([]);
	});
});

describe('map, sequence and collection rules', () => {
	const A = 'a'.repeat(32);
	const B = 'b'.repeat(32);
	const DAY = 86_400;
	const named = (artist: string, title: string, mapper = 'Mapper') =>
		`${artist} - ${title} (${mapper}) [Hard (part 2)]`;
	type Rule = MedalDefinition['rule'];
	type Conditions = Extract<Rule, { type: 'score' }>['all'];

	const earned = (rule: Rule, scores: ScoreFact[], playcount?: number) =>
		evaluateMedals([medal('m', rule)], { scores, player: { playcount } }).length === 1;
	const holds = (all: Conditions, over: Partial<ScoreFact>) =>
		earned({ type: 'score', all }, [score(over)]);

	it('reads artist, title, mapper and difficulty from the file name', () => {
		const filename = named('Some Band', 'A Song - Live (Cut)', 'Someone');
		for (const [metric, value] of [
			['artist', 'Some Band'],
			['title', 'A Song - Live (Cut)'],
			['mapper', 'Someone'],
			['difficulty', 'Hard (part 2)']
		] as const) {
			expect(holds([{ metric, op: '==', value }], { filename })).toBe(true);
		}
		expect(holds([{ metric: 'name', op: 'includes', value: 'a song' }], { filename })).toBe(true);
		expect(holds([{ metric: 'artist', op: '==', value: 'some band' }], { filename })).toBe(false);
		expect(holds([{ metric: 'artist', op: '==', value: 'Some Band' }], {})).toBe(false);
	});

	it('tells apart any, only and excluded mods, and never guesses unknown ones', () => {
		const only: Conditions = [{ metric: 'mods', op: 'only', value: ['HD'] }];
		expect(holds(only, { mods: ['HD', 'RV6'] })).toBe(true);
		expect(holds(only, { mods: ['HD', 'HR'] })).toBe(false);
		const any: Conditions = [{ metric: 'mods', op: 'any', value: ['DT', 'NC'] }];
		expect(holds(any, { mods: ['NC'] })).toBe(true);
		expect(holds(any, { mods: [] })).toBe(false);
		const without: Conditions = [{ metric: 'mods', op: 'excludes', value: ['NF'] }];
		expect(holds(without, { mods: [] })).toBe(true);
		expect(holds(without, { mods: ['NF'] })).toBe(false);
		expect(holds(without, {})).toBe(false);
	});

	it('measures the combo missing from a listed map', () => {
		const rule: Rule = {
			type: 'score',
			all: [{ metric: 'comboShort', op: '<=', value: 0 }],
			maxCombo: { [A]: 300 }
		};
		expect(earned(rule, [score({ map: A, combo: 300 })])).toBe(true);
		expect(earned(rule, [score({ map: A, combo: 299 })])).toBe(false);
		expect(earned(rule, [score({ map: B, combo: 900 })])).toBe(false);
	});

	it('reads the end of an accuracy and the minute of a date', () => {
		expect(holds([{ metric: 'accuracyTail', op: '==', value: 345 }], { accuracy: 93.45 })).toBe(
			true
		);
		expect(holds([{ metric: 'minute', op: '==', value: 0 }], { date: 7200 + 59 })).toBe(true);
		expect(holds([{ metric: 'minute', op: '==', value: 0 }], { date: 7260 })).toBe(false);
	});

	it('wants the steps of a sequence in date order', () => {
		const rule: Rule = {
			type: 'sequence',
			steps: [[{ metric: 'map', op: '==', value: A }], [{ metric: 'map', op: '==', value: B }]]
		};
		expect(earned(rule, [score({ map: B, date: 2 }), score({ map: A, date: 1 })])).toBe(true);
		expect(earned(rule, [score({ map: A, date: 2 }), score({ map: B, date: 1 })])).toBe(false);
	});

	it('counts consecutive recent songs by one mapper', () => {
		const rule: Rule = { type: 'streak', count: 3, same: 'mapper' };
		const run = (songs: Array<[string, string]>, recent = true) =>
			songs.map(([title, mapper], i) =>
				score({ date: i, recent, filename: named('Band', title, mapper) })
			);
		const by = (titles: string[]) => titles.map((t): [string, string] => [t, 'Me']);
		expect(earned(rule, run(by(['a', 'b', 'c'])))).toBe(true);
		expect(earned(rule, run(by(['a', 'b', 'a'])))).toBe(false);
		expect(earned(rule, run([...by(['a', 'b']), ['c', 'You'], ...by(['d'])]))).toBe(false);
		expect(earned(rule, run(by(['a', 'b', 'c']), false))).toBe(false);
	});

	it('notices a return after a break, for a player with enough plays', () => {
		const rule: Rule = { type: 'gap', days: 10, minPlaycount: 100 };
		const scores = [score({ date: 0, recent: true }), score({ date: 10 * DAY, recent: true })];
		expect(earned(rule, scores, 100)).toBe(true);
		expect(earned(rule, scores, 99)).toBe(false);
		expect(earned(rule, [scores[0], score({ date: 9 * DAY, recent: true })], 100)).toBe(false);
	});

	it('completes a collection once enough maps share the value', () => {
		const collection = medal('m', {
			type: 'collect',
			all: [{ metric: 'map', op: 'in', value: [A, B] }],
			count: 2,
			equal: 'accuracy'
		});
		const seen = (scores: ScoreFact[]) => collectSightings([collection], { scores });
		const first = seen([score({ map: A, accuracy: 91.5, date: 5 })]);
		expect(completeCollection(collection, first)).toBeUndefined();
		const other = seen([score({ map: B, accuracy: 90, date: 6 })]);
		expect(completeCollection(collection, [...first, ...other])).toBeUndefined();
		const match = seen([score({ map: B, accuracy: 91.5, date: 9 })]);
		expect(completeCollection(collection, [...first, ...match])).toEqual({
			id: 'm',
			achievedAt: 9
		});
	});
});

describe('speed and further built-in checks', () => {
	const at = (iso: string) => Date.parse(iso) / 1000;

	it('counts every speed mod towards the rate', () => {
		const slow = medal('m', {
			type: 'score',
			all: [{ metric: 'rate', op: '<=', value: 0.8 }]
		});
		const earned = (over: Partial<ScoreFact>) =>
			evaluateMedals([slow], { scores: [score(over)] }).length === 1;
		expect(earned({ mods: ['HT'] })).toBe(true);
		expect(earned({ mods: ['CS'], speed: 0.7 })).toBe(true);
		expect(earned({ mods: ['DT', 'CS'], speed: 0.5 })).toBe(true);
		expect(earned({ mods: ['NC', 'CS'], speed: 0.55 })).toBe(false);
		expect(earned({ mods: [] })).toBe(false);
		expect(earned({})).toBe(false);
	});

	it('applies a score check from its minimum', () => {
		const rule = medal('m', {
			type: 'builtin',
			check: 'palindrome-score',
			params: { min: 1000 }
		});
		const earned = (value: number) =>
			evaluateMedals([rule], { scores: [score({ score: value })] }).length === 1;
		expect(earned(12_321)).toBe(true);
		expect(earned(1_221)).toBe(true);
		expect(earned(12_345)).toBe(false);
		expect(earned(121)).toBe(false);
	});

	it('applies a date check against the profile', () => {
		const rule = medal('m', { type: 'builtin', check: 'registration-anniversary' });
		const earned = (iso: string, registeredAt?: number) =>
			evaluateMedals([rule], {
				player: { registeredAt },
				scores: [score({ date: at(iso) })]
			}).length === 1;
		const registered = at('2020-03-05T23:00:00Z');
		expect(earned('2022-03-05T01:00:00Z', registered)).toBe(true);
		expect(earned('2020-03-05T23:30:00Z', registered)).toBe(false);
		expect(earned('2022-03-06T01:00:00Z', registered)).toBe(false);
		expect(earned('2022-03-05T01:00:00Z')).toBe(false);
	});
});
