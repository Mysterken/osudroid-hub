<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { formatPercent } from '#lib/utils/format.ts';
	import Seo from '#lib/components/layouts/Seo.svelte';
	import type { ApiPlayer, MergedPlayer, ScraperPlayer } from '#lib/models/player.ts';
	import ContentLayout from '#lib/components/layouts/ContentLayout.svelte';
	import SearchBar from '#lib/components/ui/SearchBar.svelte';
	import ProfileInfoMobile from '#lib/components/users/profile-info/ProfileInfoMobile.svelte';
	import ProfileInfoDesktop from '#lib/components/users/profile-info/ProfileInfoDesktop.svelte';
	import TopPlays from '#lib/components/users/top-plays/TopPlays.svelte';
	import RecentPlays from '#lib/components/users/recent-plays/RecentPlays.svelte';
	import RankingPanel from '#lib/components/users/side-stats/RankingPanel.svelte';
	import StatisticsPanel from '#lib/components/users/side-stats/StatisticsPanel.svelte';
	import UserInfoPanel from '#lib/components/users/side-stats/UserInfoPanel.svelte';
	import type { BeatmapExtended } from '#lib/models/osuApi/beatmap.ts';
	import type { Play, ScraperPlay } from '#lib/models/play.ts';
	import UserIsLoading from '#lib/components/skeletons/UserIsLoading.svelte';
	import UserNotFound from '#lib/components/users/not-found/UserNotFound.svelte';
	import Footer from '#lib/components/layouts/Footer.svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import BeatmapModal from '#lib/components/ui/BeatmapModal.svelte';
	import type { PageProps } from './$types';
	import { getPlayerAvatarUrl, getUserField } from '#lib/utils/user.ts';
	import { playUtils } from '#lib/utils/playUtils.ts';
	import AnalyticsDashboard from '#lib/components/users/analytics/AnalyticsDashboard.svelte';
	import { page } from '$app/state';
	import { PlayerAnalyticsScanner } from '#lib/stores/analyticsScanner.svelte.ts';
	import FirstPlaces from '#lib/components/users/first-places/FirstPlaces.svelte';
	import TournamentHistory from '#lib/components/users/tournaments/TournamentHistory.svelte';
	import ProfileBadges from '#lib/components/users/badges/ProfileBadges.svelte';
	import { buildRoleBadges, type ProfileBadge } from '#lib/models/badge.ts';
	import type { PlayerTournamentEntry } from '#lib/models/tournament.ts';
	import type { MedalPageView } from '#lib/models/medal.ts';
	import ProfileMedals from '#lib/components/users/medals/ProfileMedals.svelte';

	import { getLocale } from '#lib/paraglide/runtime.js';

	let { data }: PageProps = $props();

	let user = $derived<ApiPlayer | ScraperPlayer | MergedPlayer | null>(data?.user);

	let userId = $derived(page.params.uid);
	let globalRank = $derived(getUserField(data?.user, 'GlobalRank', 0)) as number;
	let countryRank = $derived(getUserField(data?.user, 'CountryRank', 0)) as number;
	let scoreRank = $derived(getUserField(data?.user, 'ScoreRank', 0)) as number;
	let ppRank = $derived(getUserField(data?.user, 'PPRank', 0)) as number;
	let registered = $derived(getUserField(data?.user, 'Registered', '')) as string;
	let lastLogin = $derived(getUserField(data?.user, 'LastLogin', '')) as string;
	let bannerHash = $derived(user && 'BannerHash' in user ? user.BannerHash : undefined) as
		string | null | undefined;

	let simulatedPP = $state(0);

	let beatmaps = new SvelteMap<string, BeatmapExtended | null>();

	let isLoading = $derived(!data?.user);
	let topPlaysToShow = $state(5);
	let recentPlaysToShow = $state(5);
	let isFetchingMore = false;

	let selectedBeatmap: BeatmapExtended | null | undefined = $state();
	let selectedPlay: Play | null = $state(null);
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

	function openModal(beatmap: BeatmapExtended | null | undefined, play?: Play | null) {
		selectedBeatmap = beatmap;
		selectedPlay = play ?? null;
		dialog?.showModal();
	}

	function getDescription() {
		if (!user) return '';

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
		async function loadUser() {
			if (userId && user?.UserId?.toString() === userId) return;

			isLoading = true;

			const loadedUser = await fetchUser(userId ?? '').catch(() => null);

			if (loadedUser?.Source === 'merged') {
				({
					GlobalRank: globalRank,
					CountryRank: countryRank,
					Registered: registered,
					LastLogin: lastLogin,
					ScoreRank: scoreRank,
					PPRank: ppRank
				} = loadedUser);
			} else if (loadedUser?.Source === 'api') {
				({
					GlobalRank: globalRank,
					CountryRank: countryRank,
					Registered: registered,
					LastLogin: lastLogin
				} = loadedUser);
			} else if (loadedUser?.Source === 'scraper') {
				({ ScoreRank: scoreRank, PPRank: ppRank } = loadedUser);
			}

			user = loadedUser;

			if (user?.Top50Plays) {
				beatmaps.clear();
				await fetchBeatmapsInRange(user.Top50Plays, 0, 5);
				fetchBeatmapsInRange(user.Top50Plays, 5, 25).then((r) => void r);
			}

			isLoading = false;
		}

		loadUser();
	});

	$effect(() => {
		if (topPlaysToShow === 25 && user?.Top50Plays) {
			fetchBeatmapsInRange(user.Top50Plays, 25, 50);
		}
	});

	$effect(() => {
		const targetUid = user?.UserId;
		const top50 = user?.Top50Plays;
		const baseSimulated = top50 ? playUtils.getSimulatedPerformancePoints(top50) : 0;
		simulatedPP = baseSimulated;

		if (!targetUid || (user?.OverallPP ?? 0) > 0) return;

		let cancelled = false;
		fetch(`/api/users/${targetUid}/simulated-pp`)
			.then((r) => (r.ok ? r.json() : null))
			.then((res) => {
				if (!cancelled && typeof res?.simulatedPP === 'number' && res.simulatedPP > baseSimulated) {
					simulatedPP = res.simulatedPP;
				}
			})
			.catch(() => {});

		return () => {
			cancelled = true;
		};
	});

	$effect(() => {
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
			})
			.catch(() => {
				if (!cancelled) {
					serverBadges = [];
					tournamentHistory = [];
				}
			});

		return () => {
			cancelled = true;
		};
	});

	// Asked for here, once: the desktop and mobile layouts both show the card
	let medals = $state<MedalPageView | null>(null);
	const medalUid = $derived(user?.UserId);

	$effect(() => {
		const uid = medalUid;
		medals = null;
		if (!uid) return;
		const controller = new AbortController();
		fetch(`/api/users/${uid}/medals?locale=${getLocale()}`, { signal: controller.signal })
			.then((r) => (r.ok ? r.json() : null))
			.then((data: MedalPageView | null) => (medals = data))
			.catch(() => {});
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

<SearchBar />

<ContentLayout>
	{#if isLoading}
		<UserIsLoading />
	{:else if user}
		<BeatmapModal bind:dialog beatmap={selectedBeatmap} play={selectedPlay} />
		<!-- Desktop Layout -->
		<div class="hidden desktop-sm:grid grid-cols-[1fr_3fr] gap-8">
			<!-- Sidebar -->
			<div class="flex flex-col gap-4 w-75 sticky top-28 self-start">
				<RankingPanel
					source={user.Source}
					globalRanking={globalRank}
					countryRanking={countryRank}
					scoreRanking={scoreRank}
					ppRanking={ppRank}
				/>
				<StatisticsPanel
					source={user.Source}
					performancePoints={user.OverallPP}
					simulatedPerformancePoints={simulatedPP}
					score={user.OverallScore}
					accuracy={user.OverallAccuracy}
					playcount={user.OverallPlaycount}
				/>
				{#if user.Source === 'api' || user.Source === 'merged'}
					<UserInfoPanel {registered} {lastLogin} />
				{/if}
			</div>

			<!-- Main Content -->
			<div class="flex flex-col gap-8">
				<div class="flex flex-col">
					<ProfileInfoDesktop
						id={user.UserId}
						username={user.Username}
						country={user.Region}
						{bannerHash}
						hasBadges={allBadges.length > 0}
					/>
					<ProfileBadges badges={allBadges} />
				</div>
				{#if scanner}
					<AnalyticsDashboard
						{scanner}
						totalPlayCount={user.OverallPlaycount}
						top50Plays={user.Top50Plays}
					/>
				{/if}
				<TournamentHistory entries={tournamentHistory} username={user.Username} />
				<TopPlays
					topPlays={user.Top50Plays}
					bind:itemsToShow={topPlaysToShow}
					{beatmaps}
					{openModal}
				/>
				<RecentPlays
					recentPlays={user.Last50Scores}
					bind:itemsToShow={recentPlaysToShow}
					{openModal}
				/>
				{#if scanner}
					<FirstPlaces {scanner} {beatmaps} {openModal} />
				{/if}
				<ProfileMedals uid={user.UserId} view={medals} />
			</div>
		</div>

		<!-- Mobile/Tablet Layout -->
		<div
			class="
				desktop-sm:hidden
				flex flex-col
				phone-sm:gap-2.5 phone-sm:py-2.5
				phone-lg:gap-3.5 phone-lg:py-3.5
				tablet-sm:gap-5 tablet-sm:p-5
				tablet-lg:gap-6 tablet-lg:p-6"
		>
			<div class="flex flex-col">
				<ProfileInfoMobile
					id={user.UserId}
					source={user.Source}
					username={user.Username}
					country={user.Region}
					{bannerHash}
					hasBadges={allBadges.length > 0}
					globalRanking={globalRank}
					countryRanking={countryRank}
					scoreRanking={scoreRank}
					ppRanking={ppRank}
					performancePoints={user.OverallPP}
					simulatedPerformancePoints={simulatedPP}
					score={user.OverallScore}
					accuracy={user.OverallAccuracy}
					playcount={user.OverallPlaycount}
					{registered}
					{lastLogin}
				/>
				<ProfileBadges badges={allBadges} />
			</div>
			{#if scanner}
				<AnalyticsDashboard
					{scanner}
					totalPlayCount={user.OverallPlaycount}
					top50Plays={user.Top50Plays}
				/>
			{/if}
			<TournamentHistory entries={tournamentHistory} username={user.Username} />
			<TopPlays
				topPlays={user.Top50Plays}
				bind:itemsToShow={topPlaysToShow}
				{beatmaps}
				{openModal}
			/>
			<RecentPlays
				recentPlays={user.Last50Scores}
				bind:itemsToShow={recentPlaysToShow}
				{openModal}
			/>
			{#if scanner}
				<FirstPlaces {scanner} {beatmaps} {openModal} />
			{/if}
			<ProfileMedals uid={user.UserId} view={medals} />
		</div>
	{:else}
		<UserNotFound />
	{/if}
</ContentLayout>

<Footer />
