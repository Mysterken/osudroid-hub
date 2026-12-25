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
		op: v.picklist(['>=', '<=', '==', 'in', 'includes', 'any', 'only', 'excludes']),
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
	'perfect',
	'good',
	'bad',
	'grade',
	'mods',
	'speed',
	'mapRank',
	'monthDay',
	'rate',
	'minute',
	'accuracyTail',
	'comboShort',
	'map',
	'artist',
	'title',
	'mapper',
	'difficulty',
	'name'
] as const;

const count = v.pipe(v.number(), v.integer(), v.minValue(1));
/** Highest combo of each map, by MD5: what `comboShort` is measured against. */
const maxCombos = v.optional(v.record(v.string(), count));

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
	v.object({ type: v.literal('score'), all: conditions(scoreMetrics), maxCombo: maxCombos }),
	/** Qualifying scores on several different maps, remembered from one visit to the next. */
	v.object({
		type: v.literal('collect'),
		all: conditions(scoreMetrics),
		count,
		/** The maps counted must also share this value. */
		equal: v.optional(v.picklist(['accuracy']))
	}),
	/** One score per step, each set after the one before. */
	v.object({
		type: v.literal('sequence'),
		steps: v.pipe(v.array(conditions(scoreMetrics)), v.minLength(2))
	}),
	/** Consecutive recent plays, on different songs, by one artist or mapper. */
	v.object({ type: v.literal('streak'), count, same: v.picklist(['artist', 'mapper']) }),
	/** A recent play following a long break. */
	v.object({
		type: v.literal('gap'),
		days: v.pipe(v.number(), v.minValue(1)),
		minPlaycount: v.optional(count, 1)
	}),
	/**
	 * Anything known of the player `years` or more after they registered: a play, or the last login.
	 * Dated from the earliest such evidence, never from the anniversary alone.
	 */
	v.object({ type: v.literal('tenure'), years: count }),
	/** A score on at least one map (by MD5) of every set, remembered from one visit to the next. */
	v.object({
		type: v.literal('sets'),
		sets: v.pipe(
			v.array(v.pipe(v.array(v.pipe(v.string(), v.regex(/^[a-f0-9]{32}$/))), v.minLength(1))),
			v.minLength(1)
		)
	}),
	v.object({ type: v.literal('tournament'), all: conditions(tournamentMetrics) }),
	v.variant('check', [
		v.object({ type: v.literal('builtin'), check: v.literal('combo-matches-uid') }),
		v.object({ type: v.literal('builtin'), check: v.literal('registration-anniversary') }),
		v.object({
			type: v.literal('builtin'),
			check: v.literal('palindrome-score'),
			params: v.object({ min: v.number() })
		}),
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
	/**
	 * Shown while the medal is locked. A normal medal keeps its description behind a "reveal" control
	 * until earned. A secret one with a hint shows name, icon and hint while locked, never the
	 * description; once earned, the description sits behind that control. Without a hint it shows
	 * nothing until earned.
	 */
	hint: v.optional(localizedText),
	/** SVG file name inside the `icons/` folder next to the medal file. */
	icon: v.optional(v.pipe(v.string(), v.regex(/^[a-z0-9-]+\.svg$/))),
	/** Without a `hint`, name and description stay hidden until the player earns it. */
	secret: v.optional(v.boolean(), false),
	rule: ruleSchema
});

export const medalFileSchema = v.pipe(
	v.object({
		categories: v.array(v.object({ id: slug, name: localizedText })),
		medals: v.array(medalSchema)
	}),
	v.check(
		({ categories }) => new Set(categories.map((c) => c.id)).size === categories.length,
		'Category ids must be unique'
	),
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
	/** A placeholder for a locked secret medal, whose real id could describe it. */
	id: string;
	secret: boolean;
	/** `null` for a secret medal that has not been earned. */
	name: string | null;
	/** `null` for any secret medal that has not been earned. */
	description: string | null;
	/** What to show instead of the description while the medal is locked. */
	hint: string | null;
	iconUrl: string | null;
	earned: boolean;
	/** A medal whose date is only the earliest known, so it says "reached by". */
	milestone?: boolean;
	/** How far a locked countable medal is. Never set on a secret medal. */
	progress?: { current: number; target: number } | null;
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
