<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { formatNumber, formatPercent } from '#lib/utils/format.ts';
	import Seo from '#lib/components/layouts/Seo.svelte';
	import type { ApiPlayer, MergedPlayer, ScraperPlayer } from '#lib/models/player.ts';
	import ContentLayout from '#lib/components/layouts/ContentLayout.svelte';
	import SearchBar from '#lib/components/ui/SearchBar.svelte';
	import TopPlays from '#lib/components/users/top-plays/TopPlays.svelte';
	import RecentPlays from '#lib/components/users/recent-plays/RecentPlays.svelte';
	import type { BeatmapExtended } from '#lib/models/osuApi/beatmap.ts';
	import type { Play, ScraperPlay } from '#lib/models/play.ts';
	import UserIsLoading from '#lib/components/skeletons/UserIsLoading.svelte';
	import UserNotFound from '#lib/components/users/not-found/UserNotFound.svelte';
	import Footer from '#lib/components/layouts/Footer.svelte';
	import { SvelteMap, SvelteSet } from 'svelte/reactivity';
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import PlayerCard from '#lib/components/users/profile-info/PlayerCard.svelte';
	import ProfileTabs from '#lib/components/users/ProfileTabs.svelte';
	import {
		parseProfileView,
		profileTabOf,
		profileViewSearch,
		type ProfileTab,
		type ProfileView
	} from '#lib/utils/profileTabs.ts';
	import BeatmapModal from '#lib/components/ui/BeatmapModal.svelte';
	import type { PageProps } from './$types';
	import { getPlayerAvatarUrl, getUserField } from '#lib/utils/user.ts';
	import { playUtils } from '#lib/utils/playUtils.ts';
	import AnalyticsDashboard from '#lib/components/users/analytics/AnalyticsDashboard.svelte';
	import { page } from '$app/state';
	import { PlayerAnalyticsScanner } from '#lib/stores/analyticsScanner.svelte.ts';
	import FirstPlaces from '#lib/components/users/first-places/FirstPlaces.svelte';
	import TournamentHistory from '#lib/components/users/tournaments/TournamentHistory.svelte';
	import { buildRoleBadges, type ProfileBadge } from '#lib/models/badge.ts';
	import type { PlayerTournamentEntry } from '#lib/models/tournament.ts';
	import type { MedalPageView } from '#lib/models/medal.ts';
	import ProfileMedals from '#lib/components/users/medals/ProfileMedals.svelte';

	import { getLocale } from '#lib/paraglide/runtime.js';

	let { data }: PageProps = $props();

	let userId = $derived(page.params.uid);
	// Fetched in the browser; kept apart from `data`, which a tab change must not reset
	let fetched = $state.raw<{
		uid: string;
		user: ApiPlayer | ScraperPlayer | MergedPlayer | null;
	} | null>(null);
	let user = $derived<ApiPlayer | ScraperPlayer | MergedPlayer | null>(
		data?.user ?? (fetched && fetched.uid === userId ? fetched.user : null)
	);

	// For a player without official pp: the estimate, or how far it is from being known
	let simulatedPP = $state<number | 'pending' | 'failed'>('pending');

	let beatmaps = new SvelteMap<string, BeatmapExtended | null>();

	let isLoading = $derived(!data?.user && fetched?.uid !== userId);
	let topPlaysToShow = $state(5);
	let recentPlaysToShow = $state(5);
	let isFetchingMore = false;

	let selectedBeatmap: BeatmapExtended | null | undefined = $state();
	let selectedPlay: Play | null = $state(null);
	let selectedWeighted: number | undefined = $state();
	let dialog: HTMLDialogElement | undefined = $state();

	let scanner: PlayerAnalyticsScanner | null = $state(null);
	let serverBadges = $state<ProfileBadge[]>([]);
	let tournamentHistory = $state<PlayerTournamentEntry[]>([]);

	let allBadges = $derived.by(() => {
		const roleFlags =
			user && (user.Source === 'api' || user.Source === 'merged')
				? {
						Supporter: user.Supporter,
						CoreDeveloper: user.CoreDeveloper,
						Developer: user.Developer,
						Contributor: user.Contributor
					}
				: undefined;
		const combined = [...serverBadges, ...buildRoleBadges(roleFlags)];
		const seen = new SvelteMap<string, ProfileBadge>();
		for (const badge of combined) {
			if (!seen.has(badge.id)) seen.set(badge.id, badge);
		}
		return [...seen.values()];
	});

	async function fetchUser(
		userId: string
	): Promise<ApiPlayer | ScraperPlayer | MergedPlayer | null> {
		try {
			// Check if we have cached data from search
			const cachedData =
				typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(`user_${userId}`) : null;

			if (cachedData) {
				sessionStorage.removeItem(`user_${userId}`);
				return JSON.parse(cachedData) as ApiPlayer | ScraperPlayer | MergedPlayer;
			}

			const response = await fetch(`/api/users/${userId}`);
			if (!response.ok) return null;
			return (await response.json()) as ApiPlayer | ScraperPlayer | MergedPlayer;
		} catch (error) {
			console.error('Error fetching user:', error);
			return null;
		}
	}

	async function fetchBeatmapsBatch(topPlays: Play[]) {
		try {
			const lookups = topPlays.map((play) => ({
				filename: play.Filename,
				hash: (play as ScraperPlay)?.Hash
			}));

			const response = await fetch('/api/beatmaps', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ lookups })
			});

			if (!response.ok) return;
			const data = await response.json();

			for (const item of data) {
				beatmaps.set(item.key, item.beatmap ?? null);
			}
		} catch (error) {
			console.error('Error fetching beatmaps batch:', error);
		}
	}

	async function fetchBeatmapsInRange(topPlays: Play[], start: number, end: number) {
		if (isFetchingMore || beatmaps.size >= topPlays.length) return;

		if (start >= 25) isFetchingMore = true;

		const slice = topPlays.slice(start, end);
		await fetchBeatmapsBatch(slice);

		if (start >= 25) isFetchingMore = false;
	}

	function openModal(
		beatmap: BeatmapExtended | null | undefined,
		play?: Play | null,
		weighted?: number
	) {
		selectedBeatmap = beatmap;
		selectedPlay = play ?? null;
		selectedWeighted = weighted;
		dialog?.showModal();
	}

	function getDescription() {
		if (!user) return '';

		const globalRank = getUserField(user, 'GlobalRank', 0) as number;
		const countryRank = getUserField(user, 'CountryRank', 0) as number;
		const rank = globalRank
			? m.profile_global_rank({ rank: globalRank })
			: countryRank
				? m.profile_country_rank({ rank: countryRank })
				: '';

		const accuracy = formatPercent(user.OverallAccuracy * (user.Source === 'scraper' ? 1 : 100));

		let description = `${rank} • ${accuracy} • ${Math.round(user.OverallPP)} PP`;

		if (user.Top50Plays?.length) {
			const topPlaysInfo = user.Top50Plays.slice(0, 3)
				.map((play, index) => {
					const { songTitle, difficulty } = playUtils.convertTitleToBeatmapMetadata(play.Filename);
					const ppValue = play.MapPP ? Math.round(play.MapPP) : m.not_available();
					const mods = play.Mods.join('') || 'NM';

					return `${index + 1}. ${songTitle} [${difficulty}] +${mods} • ${ppValue}pp`;
				})
				.join('\n');

			description += `\n\n${topPlaysInfo}`;
		}

		return description;
	}

	$effect(() => {
		const uid = userId ?? '';
		if (untrack(() => data?.user?.UserId?.toString() === uid)) return;

		async function loadUser() {
			const loaded = await fetchUser(uid).catch(() => null);
			if (loaded?.Top50Plays) {
				beatmaps.clear();
				await fetchBeatmapsInRange(loaded.Top50Plays, 0, 5);
				fetchBeatmapsInRange(loaded.Top50Plays, 5, 25).then((r) => void r);
			}
			fetched = { uid, user: loaded };
		}

		untrack(loadUser);
	});

	$effect(() => {
		if (topPlaysToShow === 25 && user?.Top50Plays) {
			fetchBeatmapsInRange(user.Top50Plays, 25, 50);
		}
	});

	// The top 50 alone would give too low a figure, so nothing is shown until the server answers
	$effect(() => {
		const targetUid = user?.UserId;
		const top50 = user?.Top50Plays;
		simulatedPP = 'pending';

		if (!targetUid || (user?.OverallPP ?? 0) > 0) return;

		let cancelled = false;
		fetch(`/api/users/${targetUid}/simulated-pp`, { signal: AbortSignal.timeout(20_000) })
			.then((r) => (r.ok ? r.json() : null))
			.then((res) => {
				if (cancelled) return;
				simulatedPP =
					typeof res?.simulatedPP === 'number'
						? Math.max(res.simulatedPP, playUtils.getSimulatedPerformancePoints(top50 ?? []))
						: 'failed';
			})
			.catch(() => {
				if (!cancelled) simulatedPP = 'failed';
			});

		return () => {
			cancelled = true;
		};
	});

	let tournamentsSettled = $state(false);

	$effect(() => {
		tournamentsSettled = false;
		if (!user?.UserId) {
			serverBadges = [];
			tournamentHistory = [];
			return;
		}

		const targetUid = user.UserId;
		const username = user.Username ? `&username=${encodeURIComponent(user.Username)}` : '';
		const qs = `?locale=${getLocale()}${username}`;
		let cancelled = false;

		Promise.all([
			fetch(`/api/users/${targetUid}/badges${qs}`).then((r) => (r.ok ? r.json() : null)),
			fetch(`/api/users/${targetUid}/tournaments${qs}`).then((r) => (r.ok ? r.json() : null))
		])
			.then(([badgesData, tournamentsData]) => {
				if (cancelled) return;
				serverBadges = Array.isArray(badgesData?.badges) ? badgesData.badges : [];
				tournamentHistory = Array.isArray(tournamentsData?.tournaments)
					? tournamentsData.tournaments
					: [];
				tournamentsSettled = true;
			})
			.catch(() => {
				if (!cancelled) {
					serverBadges = [];
					tournamentHistory = [];
					tournamentsSettled = true;
				}
			});

		return () => {
			cancelled = true;
		};
	});

	// Asked for with the page, so the tab is there only when the deployment has medals
	let medals = $state<MedalPageView | null>(null);
	let medalsSettled = $state(false);
	const medalUid = $derived(user?.UserId);

	$effect(() => {
		const uid = medalUid;
		medals = null;
		medalsSettled = false;
		if (!uid) return;
		const controller = new AbortController();
		fetch(`/api/users/${uid}/medals?locale=${getLocale()}`, { signal: controller.signal })
			.then((r) => (r.ok ? r.json() : null))
			.then((data: MedalPageView | null) => {
				medals = data;
				medalsSettled = true;
			})
			.catch(() => {
				if (!controller.signal.aborted) medalsSettled = true;
			});
		return () => controller.abort();
	});

	$effect(() => {
		if (user?.UserId) {
			if (scanner && scanner.uid !== user.UserId) {
				scanner.stop();
				scanner = new PlayerAnalyticsScanner(user.UserId);
			} else if (!scanner) {
				scanner = new PlayerAnalyticsScanner(user.UserId);
			}
		}
		return () => scanner?.stop();
	});

	let cardHeight = $state(0);
	let windowHeight = $state(0);
	// The top bar and the gap under it, plus a margin below the card
	const cardFits = $derived(cardHeight > 0 && cardHeight + 112 <= windowHeight);

	const requested = $derived(parseProfileView(page.url.searchParams.get('tab')));
	const hasMedals = $derived(!!medals?.enabled);
	const hasTournaments = $derived(tournamentHistory.length > 0);
	/** A linked tab with nothing in it falls back to the top plays. */
	const view = $derived(
		(requested === 'medals' && medalsSettled && !hasMedals) ||
			(requested === 'tournaments' && tournamentsSettled && !hasTournaments)
			? 'top'
			: requested
	);
	const tab = $derived(profileTabOf(view));
	const tabs = $derived(
		(
			[
				'scores',
				'analytics',
				hasMedals || tab === 'medals' ? 'medals' : null,
				hasTournaments || tab === 'tournaments' ? 'tournaments' : null
			] satisfies (ProfileTab | null)[]
		).filter((id) => id !== null)
	);

	// A view is built when first opened and then kept, with what was chosen in it
	const visited = new SvelteSet<string>();
	$effect(() => {
		visited.add(`${userId}:${view}`);
	});
	const isBuilt = (name: ProfileView) => view === name || visited.has(`${userId}:${name}`);

	const firstPlaces = $derived.by(() => {
		if (!scanner) return null;
		const found = scanner.stats.firstPlaces;
		// Before a full scan, no first places means not looked for yet
		if (!found.length && !(scanner.mode === 'deep' && scanner.status === 'done')) return null;
		return found.filter((fp) => Number(fp.MapPP) > 0).length;
	});

	function openView(next: ProfileView) {
		goto(`${page.url.pathname}${profileViewSearch(next, page.url.searchParams)}`, {
			reset: false
		});
	}

	const scoreViews = $derived([
		{ id: 'top' as const, label: m.profile_view_top() },
		{ id: 'recent' as const, label: m.profile_view_recent() },
		{
			id: 'first' as const,
			label:
				firstPlaces === null
					? m.profile_view_first()
					: `${m.profile_view_first()} ${formatNumber(firstPlaces)}`
		}
	]);
</script>

{#if isLoading}
	<Seo title="{m.profile_title_generic()} - osu!droid Hub" />
{:else if user?.Username}
	<Seo
		title={m.profile_title({ username: user.Username })}
		description={getDescription()}
		image={getPlayerAvatarUrl(user.UserId, 256)}
		largeImage={false}
	/>
{:else}
	<Seo title="{m.user_not_found()} - osu!droid Hub" noindex />
{/if}

<svelte:head>
	{#if user?.Username}
		<meta property="profile:username" content={user.Username} />
	{/if}
</svelte:head>

<svelte:window bind:innerHeight={windowHeight} />

<SearchBar />

<ContentLayout>
	{#if isLoading}
		<UserIsLoading />
	{:else if user}
		<BeatmapModal
			bind:dialog
			beatmap={selectedBeatmap}
			play={selectedPlay}
			weighted={selectedWeighted}
		/>
		{#key user.UserId}
			<div
				class="flex flex-col gap-4 px-3 py-3 tablet-sm:p-0 desktop-sm:grid desktop-sm:grid-cols-[360px_minmax(0,1fr)] desktop-sm:items-start desktop-sm:gap-6"
			>
				<!-- Sticks only while the whole card fits under the top bar -->
				<div
					class={cardFits ? 'desktop-sm:sticky desktop-sm:top-24' : ''}
					bind:offsetHeight={cardHeight}
				>
					<PlayerCard {user} {simulatedPP} {firstPlaces} badges={allBadges} />
				</div>

				<div class="flex min-w-0 flex-col gap-4">
					<ProfileTabs {tabs} active={tab} />

					{#if tab === 'scores'}
						<div
							class="grid grid-cols-[1fr_1fr_auto] gap-2 tablet-sm:flex"
							role="group"
							aria-label={m.profile_scores_label()}
						>
							{#each scoreViews as item (item.id)}
								<button
									type="button"
									aria-pressed={view === item.id}
									onclick={() => openView(item.id)}
									class="cursor-pointer rounded-lg border px-3 py-2 text-sm font-bold whitespace-nowrap tablet-sm:px-5 {view ===
									item.id
										? 'border-transparent bg-[#E5E5E5] text-black'
										: 'border-[#3C3C3C] bg-[#2A2A2A] text-gray-200 hover:border-pink-400/60'}"
								>
									{item.label}
								</button>
							{/each}
						</div>
					{/if}

					<div id="profile-panel-{tab}" role="tabpanel" aria-labelledby="profile-tab-{tab}">
						{#if isBuilt('top')}
							<div hidden={view !== 'top'}>
								<TopPlays
									topPlays={user.Top50Plays}
									bind:itemsToShow={topPlaysToShow}
									{beatmaps}
									{openModal}
								/>
							</div>
						{/if}
						{#if isBuilt('recent')}
							<div hidden={view !== 'recent'}>
								<RecentPlays
									recentPlays={user.Last50Scores}
									bind:itemsToShow={recentPlaysToShow}
									showPp={user.Source !== 'scraper'}
									{beatmaps}
									{openModal}
								/>
							</div>
						{/if}
						{#if scanner && isBuilt('first')}
							<div hidden={view !== 'first'}>
								<FirstPlaces {scanner} {beatmaps} {openModal} />
							</div>
						{/if}
						{#if scanner && isBuilt('analytics')}
							<div hidden={view !== 'analytics'}>
								<AnalyticsDashboard
									{scanner}
									totalPlayCount={user.OverallPlaycount}
									top50Plays={user.Top50Plays}
									visible={view === 'analytics'}
								/>
							</div>
						{/if}
						{#if medals?.enabled && isBuilt('medals')}
							<div hidden={view !== 'medals'}>
								<ProfileMedals uid={user.UserId} view={medals} />
							</div>
						{/if}
						{#if hasTournaments && isBuilt('tournaments')}
							<div hidden={view !== 'tournaments'}>
								<TournamentHistory entries={tournamentHistory} username={user.Username} />
							</div>
						{/if}
						{#if (view === 'medals' && !medalsSettled) || (view === 'tournaments' && !tournamentsSettled)}
							<div class="placeholder h-40 w-full animate-pulse rounded-xl"></div>
						{/if}
					</div>
				</div>
			</div>
		{/key}
	{:else}
		<UserNotFound />
	{/if}
</ContentLayout>

<Footer />
