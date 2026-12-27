import * as v from 'valibot';
import { MAX_PARTS } from '#lib/services/analyticsUpload.ts';

export const uidSchema = v.pipe(
	v.string(),
	v.trim(),
	v.regex(/^\d{1,12}$/, 'Invalid user ID. Must be a numeric ID.')
);

export const usernameSchema = v.pipe(
	v.string(),
	v.trim(),
	v.minLength(1, 'Username is required.'),
	v.maxLength(64, 'Username is too long.'),
	v.regex(/^[^/\\\r\n\0]+$/, 'Invalid username.')
);

export const countryParamSchema = v.pipe(
	v.string(),
	v.trim(),
	v.transform((value) => (value.toLowerCase() === 'all' ? 'all' : value.toUpperCase())),
	v.regex(/^(all|[A-Z]{2})$/, 'Invalid country filter. Expected "all" or ISO alpha-2 code.')
);

function boundedIntStringSchema(min: number, max: number, label: string) {
	return v.pipe(
		v.string(),
		v.trim(),
		v.regex(/^\d+$/, `${label} must be a non-negative integer.`),
		v.transform((value) => Number(value)),
		v.integer(`${label} must be an integer.`),
		v.minValue(min, `${label} must be at least ${min}.`),
		v.maxValue(max, `${label} must be at most ${max}.`)
	);
}

export const leaderboardQuerySchema = v.object({
	type: v.optional(v.picklist(['pp', 'score']), 'pp'),
	country: v.optional(countryParamSchema, 'all'),
	page: v.optional(boundedIntStringSchema(1, 10_000, 'page'), '1'),
	// osu!droid refuses larger pages
	limit: v.optional(boundedIntStringSchema(1, 50, 'limit'), '50')
});

export const beatmapHashSchema = v.pipe(
	v.string(),
	v.trim(),
	v.regex(
		/^[a-fA-F0-9]{32}$/,
		'Invalid beatmap hash. Must be a 32-character hexadecimal MD5 string.'
	),
	v.transform((value) => value.toLowerCase())
);

export const beatmapScoresQuerySchema = v.object({
	order: v.optional(v.picklist(['sid', 'date', 'score', 'pp']), 'score'),
	page: v.optional(boundedIntStringSchema(0, 10_000, 'page'), '0')
});

export const beatmapNumericIdSchema = v.pipe(
	v.string(),
	v.trim(),
	v.regex(/^\d{1,12}$/, 'Invalid numeric beatmap ID.')
);

export const beatmapIdOrHashSchema = v.union(
	[beatmapNumericIdSchema, beatmapHashSchema],
	'Invalid beatmap identifier. Must be a numeric beatmap ID or 32-char MD5 hash.'
);

export const beatmapsetIdSchema = v.pipe(
	v.string(),
	v.trim(),
	v.regex(/^\d{1,10}$/, 'Invalid beatmapset ID.'),
	v.transform((value) => Number(value)),
	v.integer('Invalid beatmapset ID.'),
	v.minValue(0, 'Invalid beatmapset ID.'),
	v.maxValue(999_999_999, 'Invalid beatmapset ID.')
);

const optionalHashSchema = v.pipe(
	v.nullish(v.string()),
	v.transform((value) => {
		const trimmed = value?.trim();
		return trimmed ? trimmed : undefined;
	}),
	v.optional(beatmapHashSchema)
);

export const batchBeatmapLookupSchema = v.pipe(
	v.object({
		filename: v.optional(v.pipe(v.string(), v.maxLength(300)), ''),
		hash: optionalHashSchema
	}),
	v.check(
		(item) => Boolean(item.filename.trim() || item.hash),
		'Each lookup must include filename or hash.'
	)
);

export const batchBeatmapsBodySchema = v.object({
	lookups: v.pipe(
		v.array(batchBeatmapLookupSchema),
		v.maxLength(100, 'Too many lookups. Maximum is 100.')
	)
});

// A snapshot comes from anyone, so every list and record is bounded and no unknown key is kept

const MAX_MAPS = 50_000;
const shortText = v.pipe(v.string(), v.maxLength(512));
const unknownNumber = v.nullish(v.number());
const unknownText = v.nullish(shortText);

function boundedRecord<T extends v.GenericSchema>(value: T, maxEntries: number) {
	return v.pipe(v.record(shortText, value), v.maxEntries(maxEntries));
}

const modSchema = v.nullable(
	v.union([
		shortText,
		v.object({
			acronym: shortText,
			settings: v.nullish(boundedRecord(v.union([v.number(), v.boolean(), shortText]), 16))
		})
	])
);
const modsSchema = v.nullish(v.pipe(v.array(modSchema), v.maxLength(32)));

/** A score-search row, kept for the record plays. */
const scoreRowSchema = v.object({
	id: unknownNumber,
	uid: unknownNumber,
	username: unknownText,
	filename: unknownText,
	score: unknownNumber,
	combo: unknownNumber,
	mark: unknownText,
	mode: v.nullish(v.union([v.number(), shortText])),
	mods: modsSchema,
	accuracy: unknownNumber,
	perfect: unknownNumber,
	geki: unknownNumber,
	good: unknownNumber,
	katu: unknownNumber,
	bad: unknownNumber,
	miss: unknownNumber,
	sliderHeadHit: unknownNumber,
	sliderTickHit: unknownNumber,
	sliderRepeatHit: unknownNumber,
	sliderEndHit: unknownNumber,
	date: unknownNumber,
	hash: unknownText,
	pp: unknownNumber,
	ppMultiplier: unknownNumber
});

const firstPlaceSchema = v.object({
	Hash: unknownText,
	Filename: unknownText,
	MapAccuracy: unknownNumber,
	MapBad: unknownNumber,
	MapCombo: unknownNumber,
	MapGeki: unknownNumber,
	MapGood: unknownNumber,
	MapKatu: unknownNumber,
	MapMiss: unknownNumber,
	MapPP: unknownNumber,
	MapPerfect: unknownNumber,
	MapRank: unknownText,
	MapScore: unknownNumber,
	Mods: modsSchema,
	PlayedDate: unknownText,
	ScoreId: unknownNumber,
	SliderEndHit: unknownNumber,
	SliderHeadHit: unknownNumber,
	SliderRepeatHit: unknownNumber,
	SliderTickHit: unknownNumber
});

const rawPpPlaySchema = v.object({
	hash: shortText,
	date: v.pipe(v.number(), v.integer(), v.minValue(0)),
	pp: v.pipe(v.number(), v.minValue(0))
});

const bestScoreSummarySchema = v.object({
	score: v.pipe(v.number(), v.minValue(0)),
	pp: v.pipe(v.number(), v.minValue(0)),
	mark: v.pipe(v.string(), v.maxLength(8)),
	id: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0))),
	filename: v.optional(v.pipe(v.string(), v.maxLength(512))),
	date: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0))),
	accuracy: v.optional(v.pipe(v.number(), v.minValue(0))),
	combo: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0))),
	mods: v.optional(v.pipe(v.string(), v.maxLength(64)))
});

export const sharedAnalyticsSaveSchema = v.object({
	mode: v.picklist(['quick', 'deep']),
	stats: v.object({
		playCount: v.pipe(v.number(), v.integer(), v.minValue(0)),
		maxCombo: v.pipe(v.number(), v.integer(), v.minValue(0)),
		maxComboPlay: v.nullable(scoreRowSchema),
		highestScore: v.nullable(scoreRowSchema),
		grades: boundedRecord(v.number(), 32),
		hits: v.object({
			perfect: v.number(),
			geki: v.number(),
			good: v.number(),
			katu: v.number(),
			bad: v.number(),
			miss: v.number()
		}),
		mods: boundedRecord(
			v.object({
				count: v.number(),
				ppCount: v.number(),
				totalPp: v.number(),
				avgPp: v.number()
			}),
			2_000
		),
		timeline: boundedRecord(v.number(), 1_000),
		ppTimeline: v.pipe(
			v.array(v.object({ date: v.number(), cumulativePp: v.number() })),
			v.maxLength(1_000)
		),
		mappers: boundedRecord(v.number(), 30_000),
		artists: boundedRecord(v.number(), 30_000),
		firstPlaces: v.pipe(v.array(firstPlaceSchema), v.maxLength(20_000)),
		duplicateHashes: v.pipe(v.number(), v.integer(), v.minValue(0))
	}),
	lastScoreId: v.pipe(v.number(), v.integer(), v.minValue(0)),
	pagesFetched: v.pipe(v.number(), v.integer(), v.minValue(0)),
	hashesTotal: v.pipe(v.number(), v.integer(), v.minValue(0)),
	hashesChecked: v.pipe(v.number(), v.integer(), v.minValue(0)),
	checkedHashes: v.pipe(v.array(beatmapHashSchema), v.maxLength(MAX_MAPS)),
	rawPpPlays: v.pipe(v.array(rawPpPlaySchema), v.maxLength(MAX_MAPS)),
	bestScores: boundedRecord(bestScoreSummarySchema, MAX_MAPS),
	lastUpdated: v.pipe(v.number(), v.integer(), v.minValue(0))
});

/** Query of one part of a snapshot upload. */
export const uploadPartSchema = v.pipe(
	v.object({
		upload: v.pipe(v.string(), v.regex(/^[a-f0-9]{32}$/)),
		part: boundedIntStringSchema(0, MAX_PARTS - 1, 'part'),
		parts: boundedIntStringSchema(1, MAX_PARTS, 'parts')
	}),
	v.check(({ part, parts }) => part < parts, 'part must be below parts')
);

export const pruneFirstsBodySchema = v.object({
	uid: v.pipe(v.number(), v.integer(), v.minValue(1)),
	candidates: v.pipe(
		v.array(
			v.object({
				hash: beatmapHashSchema,
				bestScore: v.pipe(v.number(), v.minValue(0))
			})
		),
		v.maxLength(10_000)
	)
});

export const beatmapLeadersReportSchema = v.object({
	leaders: v.pipe(
		v.array(
			v.object({
				hash: beatmapHashSchema,
				topUid: v.optional(v.nullable(v.pipe(v.number(), v.integer(), v.minValue(1))), null),
				topUsername: v.optional(v.nullable(v.pipe(v.string(), v.maxLength(64))), null),
				topScore: v.pipe(v.number(), v.minValue(0)),
				topPp: v.optional(v.nullable(v.pipe(v.number(), v.minValue(0))), null),
				topScoreId: v.optional(v.nullable(v.pipe(v.number(), v.integer(), v.minValue(0))), null)
			})
		),
		v.maxLength(500)
	)
});

export const tournamentSlugSchema = v.pipe(
	v.string(),
	v.trim(),
	v.regex(/^[a-z0-9-]{1,80}$/, 'Invalid tournament slug.')
);

export const tournamentsQuerySchema = v.object({
	year: v.optional(
		v.pipe(
			v.string(),
			v.trim(),
			v.regex(/^\d{4}$/, 'Invalid year filter.'),
			v.transform((value) => Number(value))
		)
	),
	format: v.optional(v.picklist(['1v1', '2v2', '3v3', '4v4', 'team', 'country', 'ranking'])),
	q: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(100)))
});

export const optionalUsernameQuerySchema = v.object({
	username: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(64)))
});

export const matchOgQuerySchema = v.object({
	match: v.pipe(v.string(), v.trim(), v.minLength(1, 'Match ID is required.'), v.maxLength(80)),
	v: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(32)))
});
