<script lang="ts">
	import { fromAction } from 'svelte/attachments';
	import { m } from '#lib/paraglide/messages.js';
	import { formatCompact, formatDate, formatNumber, formatPercent } from '#lib/utils/format.ts';
	import { tooltip } from '#lib/actions/tooltip.ts';
	import { timeAgo } from '#lib/utils/time.ts';
	import { getCountryName } from '#lib/utils/countries.ts';
	import { getPlayerAvatarUrl, getPlayerBannerUrl } from '#lib/utils/user.ts';
	import { LIGHT_COVER_DARKNESS, measureCoverDarkness } from '#lib/utils/coverTone.ts';
	import ProfileBadges from '#lib/components/users/badges/ProfileBadges.svelte';
	import type { ProfileBadge } from '#lib/models/badge.ts';
	import type { ApiPlayer, MergedPlayer, ScraperPlayer } from '#lib/models/player.ts';
	import { MediaQuery } from 'svelte/reactivity';
	import { textEms } from '#lib/utils/textFit.ts';

	let {
		user,
		simulatedPP = 'pending',
		firstPlaces = null,
		badges = []
	}: {
		user: ApiPlayer | ScraperPlayer | MergedPlayer;
		/** Only read for a player without official pp. */
		simulatedPP?: number | 'pending' | 'failed';
		/** Ranked first places, or `null` while no scan says how many there are. */
		firstPlaces?: number | null;
		badges?: ProfileBadge[];
	} = $props();

	const desktop = new MediaQuery('min-width: 80rem');

	const bannerLink = $derived(
		getPlayerBannerUrl(user.UserId, 'BannerHash' in user ? user.BannerHash : undefined)
	);

	// Asked for with CORS, to read its lightness; without it if that is refused
	let cover = $derived({ src: bannerLink, cors: true, failed: false });
	let darkness = $derived.by(() => {
		void bannerLink;
		return LIGHT_COVER_DARKNESS;
	});
	let isCoverLoaded = $derived.by(() => {
		void bannerLink;
		return false;
	});
	const hasCover = $derived(!!cover.src && !cover.failed);

	let isAvatarLoading = $state(true);

	function coverLoaded(event: Event) {
		// Set in the same update as the reveal, so the layer never changes in view
		if (cover.cors) darkness = measureCoverDarkness(event.currentTarget as HTMLImageElement);
		isCoverLoaded = true;
	}

	function coverFailed() {
		cover = cover.cors
			? { src: cover.src, cors: false, failed: false }
			: { src: cover.src, cors: false, failed: true };
	}

	const source = $derived(user.Source);
	const ranks = $derived(
		user.Source === 'scraper'
			? [
					{ label: m.profile_score_rank_label(), value: user.ScoreRank },
					{ label: m.profile_pp_rank_label(), value: user.PPRank }
				]
			: [
					{ label: m.profile_global_rank_label(), value: user.GlobalRank },
					{ label: m.profile_country_rank_label(), value: user.CountryRank }
				]
	);
	const rankText = (value: number | undefined) =>
		value === undefined || value === null || Number.isNaN(Number(value))
			? m.not_available()
			: `#${formatNumber(value)}`;

	const isSimulated = $derived(user.OverallPP <= 0);
	const ppState = $derived(isSimulated && typeof simulatedPP !== 'number' ? simulatedPP : 'known');
	const pp = $derived(
		Math.round(isSimulated && typeof simulatedPP === 'number' ? simulatedPP : user.OverallPP)
	);
	const ppText = $derived(
		ppState === 'pending' ? '0,000pp' : ppState === 'failed' ? '—' : `${formatNumber(pp)}pp`
	);
	// The three figures share one size, which the longest of them decides
	const figureEms = $derived(
		(
			Math.max(
				...[rankText(ranks[0].value), rankText(ranks[1].value), ppText].map((text) =>
					textEms(text, true)
				)
			) * 1.05
		).toFixed(2)
	);
	const accuracy = $derived(
		formatPercent(source === 'scraper' ? user.OverallAccuracy : user.OverallAccuracy * 100)
	);

	const dates = $derived(
		user.Source === 'scraper'
			? null
			: {
					registered: user.Registered ? formatDate(user.Registered) : m.not_available(),
					registeredExact: user.Registered,
					lastLogin: user.LastLogin ? timeAgo(user.LastLogin) : m.not_available(),
					lastLoginExact: user.LastLogin
				}
	);
</script>

{#snippet stat(label: string, value: string)}
	<div class="min-w-0">
		<dt class="text-xs text-gray-200">{label}</dt>
		<dd class="text-sm font-bold text-white">{value}</dd>
	</div>
{/snippet}

{#snippet figure(label: string)}
	<dt class="text-xs text-gray-200">{label}</dt>
{/snippet}

<div class="@container/card w-full">
	<section
		class="player-card relative isolate overflow-hidden rounded-xl border border-white/15 bg-[#2A2A2A] text-left"
		aria-label={user.Username}
	>
		{#if hasCover}
			{#key cover.cors}
				<div
					class="pointer-events-none absolute inset-0 -z-10 transition-opacity duration-300 {isCoverLoaded
						? 'opacity-100'
						: 'opacity-0'}"
					aria-hidden="true"
				>
					<img
						src={cover.src}
						crossorigin={cover.cors ? 'anonymous' : undefined}
						alt=""
						class="absolute inset-0 size-full scale-125 object-cover blur-2xl"
					/>
					<div
						data-testid="cover-shade"
						class="absolute inset-0 bg-black"
						style="opacity: {darkness}"
					></div>
				</div>
			{/key}

			<!-- As wide as the card at every width; a wide card cuts the cover's top and bottom -->
			{#key cover.cors}
				<img
					data-testid="cover-strip"
					src={cover.src}
					crossorigin={cover.cors ? 'anonymous' : undefined}
					alt={m.user_banner_alt({ username: user.Username })}
					class="block h-[min(26.83cqi,150px)] w-full object-cover object-[50%_12%] mask-[linear-gradient(to_bottom,black_35%,transparent_96%)] transition-opacity duration-300 {isCoverLoaded
						? 'opacity-100'
						: 'opacity-0'}"
					onload={coverLoaded}
					onerror={coverFailed}
				/>
			{/key}
		{/if}

		<div
			class="relative flex items-end gap-3 px-4 @min-[39rem]/card:gap-4 @min-[39rem]/card:px-6 {hasCover
				? '-mt-10 @min-[39rem]/card:-mt-[52px] desktop-sm:-mt-11'
				: 'pt-4 @min-[39rem]/card:pt-6'}"
		>
			<div
				class="relative size-20 shrink-0 overflow-hidden rounded-[10px] border-2 border-white bg-[#1E1E1E] shadow-lg @min-[39rem]/card:size-26 desktop-sm:size-22"
			>
				{#if isAvatarLoading}
					<div class="placeholder absolute inset-0 animate-pulse"></div>
				{/if}
				<img
					src={getPlayerAvatarUrl(user.UserId)}
					onload={() => (isAvatarLoading = false)}
					alt={m.user_avatar_alt()}
					class="relative size-full object-cover transition-opacity duration-300 {isAvatarLoading
						? 'opacity-0'
						: 'opacity-100'}"
				/>
			</div>
			<div class="min-w-0 pb-0.5">
				<h1
					class="text-2xl leading-tight font-bold break-words text-white drop-shadow-md @min-[39rem]/card:text-3xl"
				>
					{user.Username}
				</h1>
				<p class="mt-1 flex items-center text-sm text-gray-100 drop-shadow">
					<span class="fi fi-{user.Region.toLowerCase()} mr-2 rounded-xs"></span>
					{getCountryName(user.Region.toUpperCase())}
				</p>
			</div>
		</div>

		<div class="px-4 py-4 @min-[39rem]/card:px-6">
			<div class="border-b border-white/15 pb-3 [container-type:inline-size]">
				<dl
					class="figures grid grid-cols-3 grid-rows-[auto_auto] gap-x-3 [--figure:22px] @min-[39rem]/card:[--figure:28px] desktop-sm:[--figure:24px]"
					style="--ems: {figureEms}"
				>
					{#each ranks as rank, i (i)}
						<div class="row-span-2 grid min-w-0 grid-rows-subgrid items-baseline">
							{@render figure(rank.label)}
							<dd class="figure leading-tight font-extrabold whitespace-nowrap text-white">
								{rankText(rank.value)}
							</dd>
						</div>
					{/each}
					<div class="row-span-2 grid min-w-0 grid-rows-subgrid items-baseline">
						{@render figure(m.leaderboard_performance())}
						<dd
							class="figure leading-tight font-extrabold whitespace-nowrap {isSimulated
								? 'text-pink-300'
								: 'text-pink-400'}"
							data-testid="performance"
							{@attach fromAction(tooltip, () => ({
								text:
									ppState === 'pending'
										? m.profile_pp_loading()
										: ppState === 'failed'
											? m.profile_pp_unavailable()
											: isSimulated
												? m.simulated_pp()
												: String(user.OverallPP)
							}))}
						>
							{#if ppState === 'pending'}
								<!-- Takes the room of a figure, so nothing moves when it arrives -->
								<span class="relative inline-block">
									<span class="invisible" aria-hidden="true">{ppText}</span>
									<span
										class="absolute inset-x-0 inset-y-1 animate-pulse rounded bg-white/15"
										aria-hidden="true"
									></span>
									<span class="sr-only">{m.profile_pp_loading()}</span>
								</span>
							{:else if ppState === 'failed'}
								<span aria-hidden="true">—</span>
								<span class="sr-only">{m.profile_pp_unavailable()}</span>
							{:else}
								{ppText}
							{/if}
						</dd>
					</div>
				</dl>
			</div>

			<dl
				class="flex flex-wrap justify-between gap-x-3 gap-y-2.5 pt-3 desktop-sm:grid desktop-sm:grid-cols-2"
			>
				{@render stat(m.profile_accuracy(), accuracy)}
				{@render stat(m.profile_plays(), formatNumber(user.OverallPlaycount))}
				{#if firstPlaces !== null}
					{@render stat(m.profile_first_places(), formatNumber(firstPlaces))}
				{/if}
				<div class="min-w-0">
					<dt class="text-xs text-gray-200">{m.profile_total_score()}</dt>
					<dd
						class="text-sm font-bold text-white"
						{@attach fromAction(tooltip, () => ({ text: formatNumber(user.OverallScore) }))}
					>
						<span class="@min-[46rem]/card:hidden desktop-sm:hidden">
							{formatCompact(user.OverallScore)}
						</span>
						<span class="hidden @min-[46rem]/card:inline desktop-sm:inline">
							{formatNumber(user.OverallScore)}
						</span>
					</dd>
				</div>
				{#if dates}
					<div class="hidden @min-[39rem]/card:block desktop-sm:block">
						<dt class="text-xs text-gray-200">{m.registered()}</dt>
						<dd
							class="text-sm font-bold text-white"
							{@attach fromAction(tooltip, () => ({ text: dates.registeredExact }))}
						>
							{dates.registered}
						</dd>
					</div>
					<div class="hidden @min-[39rem]/card:block desktop-sm:block">
						<dt class="text-xs text-gray-200">{m.last_login()}</dt>
						<dd
							class="text-sm font-bold text-white"
							{@attach fromAction(tooltip, () => ({ text: dates.lastLoginExact }))}
						>
							{dates.lastLogin}
						</dd>
					</div>
				{/if}
			</dl>
		</div>

		{#if badges.length > 0}
			<div class="border-t border-white/15 p-4 @min-[39rem]/card:px-6">
				<ProfileBadges {badges} rows={desktop.current ? 3 : 2} />
			</div>
		{/if}
	</section>

	{#if dates}
		<p class="px-1 pt-2 text-xs text-gray-400 @min-[39rem]/card:hidden desktop-sm:hidden">
			{m.profile_dates_line({ registered: dates.registered, lastLogin: dates.lastLogin })}
		</p>
	{/if}
</div>

<style>
	.figure {
		font-size: min(var(--figure), (100cqi - 24px) / 3 / var(--ems));
	}
</style>
