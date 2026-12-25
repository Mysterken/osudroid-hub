import type { MedalDefinition, MedalPageView, MedalView } from '#lib/models/medal.ts';
import type { Locale } from '#lib/paraglide/runtime.js';
import logger from '#lib/utils/logger.ts';
import { milestoneOf } from './dating.ts';
import { getMedalSet } from './definitions.ts';
import { evaluateMedals, setDates, type TournamentFact } from './evaluate.ts';
import { progressOf } from './progress.ts';
import {
	getSightings,
	getStoredMedals,
	getTotals,
	type PlayerTotals,
	type StoredMedal
} from './store.ts';
import { getTournamentFacts } from './tournamentFacts.ts';

function tournamentFacts(uid: number): TournamentFact[] {
	try {
		return getTournamentFacts(uid);
	} catch (err) {
		logger.warn({ err }, '⚠️ Could not read tournament records');
		return [];
	}
}

/** Rules dated from the plays the hub has seen, which may not be the first ones. */
const datedByEvidence = new Set(['tenure', 'sets']);

/** Sets covered so far. Never set on a secret medal, like any progress. */
function setProgress(uid: number, { id, rule, secret }: MedalDefinition) {
	if (secret || rule.type !== 'sets') return null;
	try {
		const dates = setDates(rule.sets, getSightings(uid, id));
		const current = dates.filter((date) => date !== undefined).length;
		return current < rule.sets.length ? { current, target: rule.sets.length } : null;
	} catch (err) {
		logger.warn({ err }, '⚠️ Could not read set progress');
		return null;
	}
}

/** Stored awards plus tournament medals, which are worked out from the files every time. */
function earnedBy(uid: number): Map<
	string,
	Omit<StoredMedal, 'medalId' | 'firstSeenAt'> & {
		firstSeenAt: number | null;
	}
> {
	const earned = new Map<string, { achievedAt: number | null; firstSeenAt: number | null }>();
	try {
		for (const { medalId, ...dates } of getStoredMedals(uid)) earned.set(medalId, dates);
	} catch (err) {
		logger.warn({ err }, '⚠️ Could not read stored medals');
	}
	try {
		const tournament = (getMedalSet()?.medals ?? []).filter((m) => m.rule.type === 'tournament');
		for (const award of evaluateMedals(tournament, { uid, tournament: getTournamentFacts(uid) })) {
			earned.set(award.id, { achievedAt: award.achievedAt || null, firstSeenAt: null });
		}
	} catch (err) {
		logger.warn({ err }, '⚠️ Could not work out tournament medals');
	}
	return earned;
}

/** What of a medal's texts and icon may be shown, earned or not. */
function publicFields(medal: MedalDefinition, locale: Locale, earned: boolean) {
	// A hint is what lets a secret medal be listed by name before it is earned
	const hidden = medal.secret && !medal.hint && !earned;
	return {
		secret: medal.secret,
		name: hidden ? null : medal.name[locale],
		description: medal.secret && !earned ? null : medal.description[locale],
		hint: medal.hint?.[locale] ?? null,
		iconUrl: hidden || !medal.icon ? null : `/api/medals/icons/${medal.icon}`
	};
}

/** Every medal in one language, marked with what `uid` has earned. */
export function getMedalView(uid: number | null, locale: Locale): MedalPageView {
	const set = getMedalSet();
	if (!set) return { enabled: false, categories: [], earnedCount: 0, total: 0 };

	const earned = uid === null ? new Map() : earnedBy(uid);
	let earnedCount = 0;

	let lockedSecrets = 0;

	let totals: PlayerTotals = {};
	if (uid !== null) {
		try {
			totals = getTotals(uid);
		} catch (err) {
			logger.warn({ err }, '⚠️ Could not read player totals');
		}
	}
	const tournament = uid === null ? [] : tournamentFacts(uid);

	const toView = (medal: (typeof set.medals)[number]): MedalView => {
		const dates = earned.get(medal.id);
		if (dates) earnedCount++;
		// What a locked secret asks for never leaves the server
		const locked = medal.secret && !dates;
		return {
			...publicFields(medal, locale, Boolean(dates)),
			id: locked ? `locked-${++lockedSecrets}` : medal.id,
			earned: Boolean(dates),
			milestone: Boolean(dates && (milestoneOf(medal) || datedByEvidence.has(medal.rule.type))),
			progress:
				uid === null || dates
					? null
					: (setProgress(uid, medal) ?? progressOf(medal, totals, tournament)),
			achievedAt: dates?.achievedAt ?? null,
			firstSeenAt: dates?.firstSeenAt ?? null
		};
	};

	const categories = set.categories.map((category) => ({
		id: category.id,
		name: category.name[locale],
		medals: set.medals.filter((m) => m.category === category.id).map(toView)
	}));

	return { enabled: true, categories, earnedCount, total: set.medals.length };
}
