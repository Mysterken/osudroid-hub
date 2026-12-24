import * as v from 'valibot';

/**
 * Format of the medal file (`data/medals/medals.json`). The file is private to each deployment:
 * see `examples/medals/README.md`.
 */
const slug = v.pipe(v.string(), v.regex(/^[a-z0-9-]+$/), v.maxLength(64));
const localizedText = v.object({
	en: v.pipe(v.string(), v.trim(), v.minLength(1)),
	fr: v.pipe(v.string(), v.trim(), v.minLength(1))
});

function condition<const M extends readonly string[]>(metrics: M) {
	return v.object({
		metric: v.picklist(metrics),
		op: v.picklist(['>=', '<=', '==', 'in', 'includes']),
		value: v.union([v.number(), v.string(), v.array(v.string())])
	});
}

function conditions<const M extends readonly string[]>(metrics: M) {
	return v.pipe(v.array(condition(metrics)), v.minLength(1));
}

const playerMetrics = [
	'playcount',
	'rankedScore',
	'pp',
	'globalRank',
	'countryRank',
	'accuracy',
	'accountAgeDays',
	'daysSinceLogin'
] as const;

const scoreMetrics = [
	'combo',
	'score',
	'pp',
	'accuracy',
	'miss',
	'grade',
	'mods',
	'speed',
	'mapRank',
	'monthDay'
] as const;

const tournamentMetrics = [
	'editions',
	'wins',
	'podiums',
	'bestPlacement',
	'staffed',
	'qualifiers',
	'matchScores',
	'flawlessMatchScores'
] as const;

const ruleSchema = v.variant('type', [
	v.object({ type: v.literal('player'), all: conditions(playerMetrics) }),
	v.object({ type: v.literal('score'), all: conditions(scoreMetrics) }),
	v.object({ type: v.literal('tournament'), all: conditions(tournamentMetrics) }),
	v.variant('check', [
		v.object({ type: v.literal('builtin'), check: v.literal('combo-matches-uid') }),
		v.object({
			type: v.literal('builtin'),
			check: v.literal('repeated-digits'),
			params: v.object({ min: v.number() })
		}),
		v.object({
			type: v.literal('builtin'),
			check: v.literal('equal-hits'),
			params: v.object({ min: v.number() })
		}),
		v.object({
			type: v.literal('builtin'),
			check: v.literal('grades-in-window'),
			params: v.object({
				grades: v.array(v.string()),
				count: v.pipe(v.number(), v.integer(), v.minValue(1)),
				hours: v.pipe(v.number(), v.minValue(1))
			})
		})
	])
]);

const medalSchema = v.object({
	id: slug,
	category: slug,
	name: localizedText,
	description: localizedText,
	/** SVG file name inside the `icons/` folder next to the medal file. */
	icon: v.optional(v.pipe(v.string(), v.regex(/^[a-z0-9-]+\.svg$/))),
	/** Name and description stay hidden until the player earns it. */
	secret: v.optional(v.boolean(), false),
	rule: ruleSchema
});

export const medalFileSchema = v.pipe(
	v.object({
		categories: v.array(v.object({ id: slug, name: localizedText })),
		medals: v.array(medalSchema)
	}),
	v.check(
		({ medals }) => new Set(medals.map((m) => m.id)).size === medals.length,
		'Medal ids must be unique'
	),
	v.check(
		({ categories, medals }) => medals.every((m) => categories.some((c) => c.id === m.category)),
		'Every medal needs a category listed in "categories"'
	)
);

export type MedalFile = v.InferOutput<typeof medalFileSchema>;
export type MedalDefinition = v.InferOutput<typeof medalSchema>;
export type MedalRule = MedalDefinition['rule'];

export interface MedalView {
	id: string;
	/** `null` for a secret medal that has not been earned. */
	name: string | null;
	description: string | null;
	iconUrl: string | null;
	earned: boolean;
	/** Unix seconds: the qualifying play or event happened no later than this. */
	achievedAt: number | null;
	/** Unix seconds: when this hub first saw the player qualify. */
	firstSeenAt: number | null;
}

export interface MedalPageView {
	/** False when this deployment has no medal file. */
	enabled: boolean;
	categories: Array<{ id: string; name: string; medals: MedalView[] }>;
	earnedCount: number;
	total: number;
}
