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

	let {
		user,
		simulatedPP = 0,
		firstPlaces = null,
		badges = []
	}: {
		user: ApiPlayer | ScraperPlayer | MergedPlayer;
		simulatedPP?: number;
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

	const isSimulated = $derived(user.OverallPP === 0 && simulatedPP !== 0);
	const pp = $derived(Math.round(isSimulated ? simulatedPP : user.OverallPP));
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

<div class="@container w-full">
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
		{/if}

		<div class="@2xl:grid @2xl:grid-cols-[410px_minmax(0,1fr)]">
			<div class="flex min-w-0 flex-col @2xl:border-r @2xl:border-white/15">
				{#if hasCover}
					{#key cover.cors}
						<img
							data-testid="cover-strip"
							src={cover.src}
							crossorigin={cover.cors ? 'anonymous' : undefined}
							alt={m.user_banner_alt({ username: user.Username })}
							class="block aspect-[410/110] w-full max-w-[480px] object-cover mask-[linear-gradient(to_bottom,black_35%,transparent_96%)] transition-opacity duration-300 {isCoverLoaded
								? 'opacity-100'
								: 'opacity-0'}"
							onload={coverLoaded}
							onerror={coverFailed}
						/>
					{/key}
				{/if}

				<div
					class="relative flex items-end gap-3 px-4 {hasCover
						? '-mt-10 desktop-sm:-mt-11'
						: 'pt-4'}"
				>
					<div
						class="relative size-20 shrink-0 overflow-hidden rounded-[10px] border-2 border-white bg-[#1E1E1E] shadow-lg desktop-sm:size-22"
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
						<h1 class="text-2xl leading-tight font-bold break-words text-white drop-shadow-md">
							{user.Username}
						</h1>
						<p class="mt-1 flex items-center text-sm text-gray-100 drop-shadow">
							<span class="fi fi-{user.Region.toLowerCase()} mr-2 rounded-xs"></span>
							{getCountryName(user.Region.toUpperCase())}
						</p>
					</div>
				</div>

				{#if dates}
					<dl class="mt-auto hidden px-4 pt-6 pb-4 text-sm @2xl:block">
						<div class="flex justify-between gap-3 py-1">
							<dt class="text-gray-200">{m.registered()}</dt>
							<dd
								class="font-bold text-white"
								{@attach fromAction(tooltip, () => ({ text: dates.registeredExact }))}
							>
								{dates.registered}
							</dd>
						</div>
						<div class="flex justify-between gap-3 py-1">
							<dt class="text-gray-200">{m.last_login()}</dt>
							<dd
								class="font-bold text-white"
								{@attach fromAction(tooltip, () => ({ text: dates.lastLoginExact }))}
							>
								{dates.lastLogin}
							</dd>
						</div>
					</dl>
				{/if}
			</div>

			<div class="min-w-0 p-4 desktop-sm:pt-5">
				<dl
					class="grid grid-cols-[repeat(3,auto)] justify-between gap-x-3 border-b border-white/15 pb-3 @2xl:grid-cols-[repeat(2,auto)] @2xl:justify-start @2xl:gap-x-10 desktop-sm:grid-cols-[repeat(3,auto)] desktop-sm:justify-between desktop-sm:gap-x-3"
				>
					<div
						class="row-span-2 grid grid-rows-subgrid items-baseline @2xl:col-span-2 desktop-sm:col-span-1"
					>
						<dt class="text-xs text-gray-200">{ranks[0].label}</dt>
						<dd class="text-4xl leading-tight font-extrabold text-white">
							{rankText(ranks[0].value)}
						</dd>
					</div>
					<div class="row-span-2 grid grid-rows-subgrid items-baseline">
						<dt class="text-xs text-gray-200">{ranks[1].label}</dt>
						<dd class="text-xl leading-tight font-bold text-white">{rankText(ranks[1].value)}</dd>
					</div>
					<div class="row-span-2 grid grid-rows-subgrid items-baseline">
						<dt class="text-xs text-gray-200">{m.leaderboard_performance()}</dt>
						<dd
							class="text-2xl leading-tight font-extrabold {isSimulated
								? 'text-pink-300 opacity-90'
								: 'text-pink-400'}"
							{@attach fromAction(tooltip, () => ({
								text: isSimulated ? m.simulated_pp() : String(user.OverallPP)
							}))}
						>
							{formatNumber(pp)}pp
						</dd>
					</div>
				</dl>

				<dl
					class="flex flex-wrap justify-between gap-x-3 gap-y-2.5 pt-3 @2xl:grid @2xl:grid-cols-2 desktop-sm:grid desktop-sm:grid-cols-2"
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
							<span class="@2xl:hidden desktop-sm:inline">
								{desktop.current
									? formatNumber(user.OverallScore)
									: formatCompact(user.OverallScore)}
							</span>
							<span class="hidden @2xl:inline desktop-sm:hidden">
								{formatNumber(user.OverallScore)}
							</span>
						</dd>
					</div>
					{#if dates}
						<div class="hidden desktop-sm:block">
							<dt class="text-xs text-gray-200">{m.registered()}</dt>
							<dd
								class="text-sm font-bold text-white"
								{@attach fromAction(tooltip, () => ({ text: dates.registeredExact }))}
							>
								{dates.registered}
							</dd>
						</div>
						<div class="hidden desktop-sm:block">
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
		</div>

		{#if badges.length > 0}
			<div class="border-t border-white/15 p-4">
				<ProfileBadges {badges} rows={desktop.current ? 3 : 2} />
			</div>
		{/if}
	</section>

	{#if dates}
		<p class="px-1 pt-2 text-xs text-gray-400 @2xl:hidden desktop-sm:hidden">
			{m.profile_dates_line({ registered: dates.registered, lastLogin: dates.lastLogin })}
		</p>
	{/if}
</div>
