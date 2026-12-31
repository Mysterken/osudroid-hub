import * as v from 'valibot';

export const TournamentFormatSchema = v.picklist([
	'1v1',
	'2v2',
	'3v3',
	'4v4',
	'team',
	'country',
	'ranking'
]);

export const TournamentStatusSchema = v.picklist(['completed', 'ongoing', 'upcoming']);
export const TournamentCategorySchema = v.picklist(['official', 'unofficial']);

export const TournamentLinksSchema = v.object({
	sheet: v.optional(v.string()),
	bracket: v.optional(v.string()),
	forum: v.optional(v.string()),
	discord: v.optional(v.string()),
	stream: v.optional(v.string()),
	wiki: v.optional(v.string()),
	results: v.optional(v.string())
});

export const TournamentRulesSchema = v.object({
	format: v.optional(v.string()),
	scoring: v.optional(v.string()),
	elimination: v.optional(v.string()),
	winCondition: v.optional(v.string()),
	notes: v.optional(v.string())
});

export const TournamentPlayerSchema = v.object({
	uid: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
	username: v.pipe(v.string(), v.trim(), v.minLength(1)),
	country: v.optional(v.pipe(v.string(), v.trim())),
	countryCode: v.optional(v.pipe(v.string(), v.trim())),
	rank: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1)))
});

export const TournamentBadgeGrantSchema = v.object({
	title: v.pipe(v.string(), v.trim(), v.minLength(1)),
	shortLabel: v.optional(v.pipe(v.string(), v.trim())),
	description: v.optional(v.string()),
	imageUrl: v.optional(v.string()),
	accentColor: v.optional(v.string())
});

export const TournamentStandingSchema = v.object({
	placement: v.pipe(v.string(), v.trim(), v.minLength(1)),
	placementRank: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
	seed: v.optional(v.string()),
	teamName: v.optional(v.string()),
	country: v.optional(v.string()),
	countryCode: v.optional(v.string()),
	players: v.pipe(v.array(TournamentPlayerSchema), v.minLength(1)),
	badgeGrant: v.optional(TournamentBadgeGrantSchema)
});

export const TournamentStaffGroupSchema = v.object({
	role: v.pipe(v.string(), v.trim(), v.minLength(1)),
	players: v.pipe(v.array(TournamentPlayerSchema), v.minLength(1)),
	grantsBadge: v.optional(v.boolean())
});

export const TournamentMappoolMapSchema = v.object({
	slot: v.pipe(v.string(), v.trim(), v.minLength(1)),
	title: v.pipe(v.string(), v.trim(), v.minLength(1)),
	description: v.optional(v.string()),
	beatmapsetId: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
	beatmapId: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
	hash: v.optional(v.string()),
	sr: v.optional(v.pipe(v.number(), v.minValue(0))),
	droidSr: v.optional(v.pipe(v.number(), v.minValue(0))),
	ar: v.optional(v.number()),
	od: v.optional(v.number()),
	cs: v.optional(v.number()),
	hp: v.optional(v.number()),
	bpm: v.optional(v.number()),
	length: v.optional(v.string()),
	mapper: v.optional(v.string()),
	nominator: v.optional(v.string()),
	coverUrl: v.optional(v.string()),
	url: v.optional(v.string())
});

export const TournamentMappoolRoundSchema = v.object({
	round: v.pipe(v.string(), v.trim(), v.minLength(1)),
	packUrl: v.optional(v.string()),
	maps: v.array(TournamentMappoolMapSchema)
});

export const TournamentMatchPlayerScoreSchema = v.object({
	uid: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
	username: v.pipe(v.string(), v.trim(), v.minLength(1)),
	score: v.number(),
	rank: v.optional(v.string()),
	mods: v.optional(v.array(v.string())),
	accuracy: v.optional(v.pipe(v.number(), v.minValue(0), v.maxValue(100))),
	maxCombo: v.optional(v.number()),
	pp: v.optional(v.number()),
	great: v.optional(v.number()),
	ok: v.optional(v.number()),
	meh: v.optional(v.number()),
	miss: v.optional(v.number()),
	sliderTicks: v.optional(v.number()),
	sliderTicksMax: v.optional(v.number()),
	sliderEnds: v.optional(v.number()),
	sliderEndsMax: v.optional(v.number())
});

export const TournamentMatchMapScoreSchema = v.object({
	slot: v.optional(v.string()),
	scoreA: v.optional(v.number()),
	scoreB: v.optional(v.number()),
	winner: v.optional(v.picklist(['A', 'B'])),
	pickedBy: v.optional(v.picklist(['A', 'B', 'TB'])),
	playerScoresA: v.optional(v.array(TournamentMatchPlayerScoreSchema)),
	playerScoresB: v.optional(v.array(TournamentMatchPlayerScoreSchema))
});

export const TournamentMatchSchema = v.object({
	id: v.optional(v.string()),
	round: v.pipe(v.string(), v.trim(), v.minLength(1)),
	bracket: v.optional(v.picklist(['upper', 'lower', 'grand_finals', 'group', 'qualifiers'])),
	/** Name of the mappool the match was played on, when the round name does not say it. */
	poolRound: v.optional(v.string()),
	roomId: v.optional(v.string()),
	date: v.optional(v.string()),
	timestamp: v.optional(v.number()),
	teamA: v.pipe(v.string(), v.trim(), v.minLength(1)),
	teamB: v.pipe(v.string(), v.trim(), v.minLength(1)),
	uidA: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
	uidB: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
	playersA: v.optional(v.array(TournamentPlayerSchema)),
	playersB: v.optional(v.array(TournamentPlayerSchema)),
	countryA: v.optional(v.string()),
	countryB: v.optional(v.string()),
	scoreA: v.pipe(v.number(), v.integer(), v.minValue(0)),
	scoreB: v.pipe(v.number(), v.integer(), v.minValue(0)),
	/** The source says who won but not by how much: `winner` is shown instead of the score. */
	scoresUnknown: v.optional(v.boolean()),
	winner: v.optional(v.picklist(['A', 'B'])),
	referee: v.optional(v.string()),
	streamer: v.optional(v.string()),
	commentator: v.optional(v.string()),
	vodUrl: v.optional(v.string()),
	mpLink: v.optional(v.string()),
	bansA: v.optional(v.array(v.string())),
	bansB: v.optional(v.array(v.string())),
	picksA: v.optional(v.array(v.string())),
	picksB: v.optional(v.array(v.string())),
	maps: v.optional(v.array(TournamentMatchMapScoreSchema)),
	resultType: v.optional(v.picklist(['normal', 'wbd', 'forfeit', 'dq'])),
	note: v.optional(v.string())
});

export const TournamentQualifierEntrySchema = v.object({
	rank: v.pipe(v.number(), v.integer(), v.minValue(1)),
	group: v.optional(v.string()),
	uid: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
	username: v.pipe(v.string(), v.trim(), v.minLength(1)),
	countryCode: v.optional(v.string()),
	totalScore: v.optional(v.number()),
	zSum: v.optional(v.number()),
	mapScores: v.optional(
		v.record(
			v.string(),
			v.object({
				rank: v.optional(v.number()),
				score: v.optional(v.number())
			})
		)
	)
});

/** One row of a score ranking: an event decided by score alone, without matches. */
export const TournamentRankingEntrySchema = v.object({
	rank: v.pipe(v.number(), v.integer(), v.minValue(1)),
	/** The account the player used at the time. */
	uid: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
	/** The account to link to, when it is not `uid`; `null` when there is none to link to. */
	profileUid: v.optional(v.nullable(v.pipe(v.number(), v.integer(), v.minValue(1)))),
	/** The name the player used at the time. */
	username: v.pipe(v.string(), v.trim(), v.minLength(1)),
	countryCode: v.optional(v.pipe(v.string(), v.trim())),
	score: v.number(),
	best5: v.optional(v.number()),
	recent10: v.optional(v.number()),
	grade: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1)))
});

export const TournamentSchema = v.object({
	slug: v.pipe(v.string(), v.regex(/^[a-z0-9-]+$/)),
	name: v.pipe(v.string(), v.trim(), v.minLength(1)),
	shortName: v.pipe(v.string(), v.trim(), v.minLength(1)),
	edition: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
	year: v.pipe(v.number(), v.integer(), v.minValue(2015), v.maxValue(2100)),
	startDate: v.pipe(v.string(), v.trim(), v.minLength(1)),
	endDate: v.optional(v.string()),
	format: TournamentFormatSchema,
	status: TournamentStatusSchema,
	category: v.optional(TournamentCategorySchema),
	description: v.optional(v.string()),
	bannerUrl: v.optional(v.string()),
	badgeImageUrl: v.optional(v.string()),
	tiebreakerSetId: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
	accentColor: v.optional(v.string()),
	rules: v.optional(TournamentRulesSchema),
	links: v.optional(TournamentLinksSchema, {}),
	standings: v.array(TournamentStandingSchema),
	/** May hold only the top of the field; `participantCount` then gives its full size. */
	ranking: v.optional(v.array(TournamentRankingEntrySchema)),
	participantCount: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
	staff: v.optional(v.array(TournamentStaffGroupSchema), []),
	mappools: v.optional(v.array(TournamentMappoolRoundSchema), []),
	matches: v.optional(v.array(TournamentMatchSchema), []),
	qualifiers: v.optional(v.array(TournamentQualifierEntrySchema), []),
	teamQualifiers: v.optional(v.array(TournamentQualifierEntrySchema), [])
});

export type TournamentMatchPlayerScore = v.InferOutput<typeof TournamentMatchPlayerScoreSchema>;
export type TournamentMatchMapScore = v.InferOutput<typeof TournamentMatchMapScoreSchema>;
export type TournamentPlayer = v.InferOutput<typeof TournamentPlayerSchema>;
export type TournamentMappoolMap = v.InferOutput<typeof TournamentMappoolMapSchema>;
export type TournamentFormat = v.InferOutput<typeof TournamentFormatSchema>;
export type TournamentStatus = v.InferOutput<typeof TournamentStatusSchema>;
export type TournamentCategory = v.InferOutput<typeof TournamentCategorySchema>;
type TournamentLinks = v.InferOutput<typeof TournamentLinksSchema>;
type TournamentBadgeGrant = v.InferOutput<typeof TournamentBadgeGrantSchema>;
export type TournamentStanding = v.InferOutput<typeof TournamentStandingSchema>;
export type TournamentRankingEntry = v.InferOutput<typeof TournamentRankingEntrySchema>;
export type TournamentMappoolRound = v.InferOutput<typeof TournamentMappoolRoundSchema>;
export type TournamentMatch = v.InferOutput<typeof TournamentMatchSchema>;
export type Tournament = v.InferOutput<typeof TournamentSchema>;

export interface TournamentSearchIndex {
	players: string[];
	teams: string[];
	staff: string[];
	maps: string[];
}

export interface TournamentSummary {
	slug: string;
	name: string;
	shortName: string;
	edition?: number;
	year: number;
	startDate: string;
	endDate?: string;
	format: TournamentFormat;
	status: TournamentStatus;
	category?: TournamentCategory;
	description?: string;
	bannerUrl?: string;
	tiebreakerSetId?: number;
	accentColor?: string;
	links: TournamentLinks;
	participantCount: number;
	mappoolCount: number;
	matchCount: number;
	staffCount: number;
	hasQualifiers: boolean;
	hasBracket: boolean;
	podium: TournamentStanding[];
	/** The round being played, while the event runs. */
	round?: string;
	searchIndex?: TournamentSearchIndex;
}

export interface HallOfFameEntry {
	uid?: number;
	username: string;
	countryCode?: string;
	titles: number;
	podiums: number;
	appearances: number;
	bestPlacement: string;
	bestPlacementRank: number;
	tournaments: Array<{
		slug: string;
		shortName: string;
		year: number;
		placement: string;
	}>;
}

export interface PlayerTournamentEntry {
	slug: string;
	name: string;
	shortName: string;
	edition?: number;
	year: number;
	startDate: string;
	endDate?: string;
	format: TournamentFormat;
	kind: 'player' | 'staff';
	placement?: string;
	placementRank?: number;
	/** Size of the whole field, to say what a place in a score ranking is out of. */
	participantCount?: number;
	/** Name the ranking lists the player under, when it may not be their current one. */
	highlightName?: string;
	grade?: string;
	/** Position of `grade` among the event's grades, best first. */
	gradeTier?: number;
	teamName?: string;
	staffRole?: string;
	grantsBadge?: boolean;
	badgeGrant?: TournamentBadgeGrant;
	badgeImageUrl?: string;
	bannerUrl?: string;
	accentColor?: string;
}
