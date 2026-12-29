<script lang="ts">
	import { fromAction } from 'svelte/attachments';
	import { playUtils, type ModStats } from '#lib/utils/playUtils.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { formatNumber, formatPercent } from '#lib/utils/format.ts';
	import { RefreshCwIcon, RotateCcwIcon, SearchIcon, SquareIcon, ZapIcon } from '@lucide/svelte';
	import { PlayerAnalyticsScanner } from '#lib/stores/analyticsScanner.svelte.ts';
	import LetterRank from '#lib/components/ui/LetterRank.svelte';
	import ModIcon from '#lib/components/ui/ModIcon.svelte';
	import { formatRelativeTime } from '#lib/utils/time.ts';
	import { tooltip } from '#lib/actions/tooltip.ts';
	import TimelineChart from '#lib/components/users/analytics/TimelineChart.svelte';
	import type { Play } from '#lib/models/play.ts';

	let {
		scanner,
		totalPlayCount = 0,
		top50Plays = [],
		visible = true
	}: {
		scanner: PlayerAnalyticsScanner;
		totalPlayCount?: number;
		top50Plays?: Play[];
		/** False while another tab is open: the chart cannot be drawn hidden. */
		visible?: boolean;
	} = $props();

	let rankedOnly = $state(false);
	let isScanning = $derived(
		['scraping_profile', 'scanning_firsts', 'rate_limited'].includes(scanner.status)
	);

	// Global Request & ETA
	let estimatedPages = $derived(Math.max(1, Math.ceil(totalPlayCount / 100)));

	let reqLeft = $derived.by(() => {
		if (scanner.status === 'idle' || scanner.status === 'done' || scanner.status === 'failed')
			return 0;

		let left = 0;
		if (
			(scanner.status === 'scraping_profile' ||
				(scanner.status === 'rate_limited' && scanner.hashesTotal === 0)) &&
			scanner.lastScoreId === 0
		) {
			left += Math.max(0, estimatedPages - scanner.pagesFetched);
		}
		if (scanner.hashesTotal > 0) {
			left += Math.max(0, scanner.hashesTotal - scanner.hashesChecked);
		}

		return left;
	});

	let progressDetail = $derived.by(() => {
		if (reqLeft <= 0) return '';

		// Realistic active fetching time (Burst speed: ~50ms per request)
		const requestTime = reqLeft * 0.05;

		// Rate Limit Bottleneck (20 requests / minute)
		const futurePenalties = Math.floor((reqLeft - 1) / 20);
		const penaltyTime = Math.max(0, futurePenalties) * 60;

		// Total ETA calculation
		const totalSecondsLeft = requestTime + penaltyTime + (scanner.rateLimitCountdown || 0);

		return m.analytics_eta({
			count: reqLeft,
			minutes: Math.floor(totalSecondsLeft / 60),
			seconds: Math.floor(totalSecondsLeft % 60)
		});
	});

	let progressPercent = $derived.by(() => {
		if (scanner.status === 'done') return 100;
		if (scanner.status === 'idle') return 0;

		const completedReqs = scanner.pagesFetched + scanner.hashesChecked;
		const totalReqs = estimatedPages + scanner.hashesTotal;

		return Math.min(99, Math.round((completedReqs / Math.max(1, totalReqs)) * 100));
	});

	let progressText = $derived.by(() => {
		const quick = scanner.mode === 'quick';
		if (scanner.status === 'rate_limited')
			return m.analytics_rate_limited({ seconds: scanner.rateLimitCountdown });
		if (scanner.status === 'scraping_profile') {
			const pages = { page: scanner.pagesFetched, total: estimatedPages };
			return quick ? m.analytics_quick_progress(pages) : m.analytics_deep_progress(pages);
		}
		if (scanner.status === 'scanning_firsts')
			return m.analytics_verifying_firsts({
				checked: scanner.hashesChecked,
				total: scanner.hashesTotal
			});
		if (scanner.status === 'failed')
			return m.analytics_failed({ reason: scanner.error || m.analytics_unknown_error() });
		if (scanner.status === 'done')
			return quick ? m.analytics_quick_done() : m.analytics_deep_done();
		return m.analytics_ready();
	});

	// Derived Top Stats
	function playModKey(mods: Play['Mods']): string {
		if (!Array.isArray(mods)) return 'NM';
		return mods.map((mod) => (typeof mod === 'string' ? mod : mod.acronym)).join('');
	}

	const hasUsableHistoryMods = $derived(
		!playUtils.isUnknownModBreakdown(scanner.stats.mods, top50Plays)
	);
	const hasPartialHistoryMods = $derived(
		playUtils.isPartialModBreakdown(scanner.stats.mods, scanner.stats.playCount, top50Plays)
	);

	let topMods = $derived.by(() => {
		const buckets = hasUsableHistoryMods
			? Object.entries(scanner.stats.mods)
			: top50Plays.map((play): [string, ModStats] => {
					const pp = play.MapPP ?? 0;
					return [playModKey(play.Mods), { count: 1, ppCount: 1, totalPp: pp, avgPp: pp }];
				});

		return Object.entries(playUtils.mergeModStats(buckets))
			.sort(([, a], [, b]) => b.count - a.count)
			.slice(0, 5);
	});

	let topMappers = $derived(
		Object.entries(scanner.stats.mappers)
			.sort(([, a], [, b]) => b - a)
			.slice(0, 5)
	);

	let topArtists = $derived.by(() => {
		const counts: Record<string, number> = {};

		for (let [artist, count] of Object.entries(scanner.stats.artists)) {
			const name = ['V.A.', 'V.A', 'Various Artists'].includes(artist)
				? m.analytics_various_artists()
				: artist;
			counts[name] = (counts[name] || 0) + count;
		}

		return Object.entries(counts)
			.sort(([, a], [, b]) => b - a)
			.slice(0, 5);
	});

	let rankedFirstsCount = $derived(
		scanner.stats.firstPlaces.filter((fp) => Number(fp.MapPP) > 0).length
	);
	let unrankedFirstsCount = $derived(
		scanner.stats.firstPlaces.filter((fp) => Number(fp.MapPP) <= 0).length
	);

	const ICON_MODS = [
		'AP',
		'AT',
		'CM',
		'DT',
		'EZ',
		'FL',
		'HD',
		'HF',
		'HR',
		'HT',
		'NC',
		'NF',
		'PF',
		'PR',
		'RX',
		'SD',
		'SO',
		'TP'
	];
	const modsOf = (key: string): string[] =>
		key === 'NM' ? [] : (key.match(/x\d+(?:\.\d+)?|[A-Z][A-Z0-9]/g) ?? [key]);
	const mostUsed = $derived(Math.max(1, ...topMods.map(([, stats]) => stats.count)));

	let hits300 = $derived(scanner.stats.hits.perfect + scanner.stats.hits.geki);
	let hits100 = $derived(scanner.stats.hits.good + scanner.stats.hits.katu);
	let hits50 = $derived(scanner.stats.hits.bad);
	let hitsMiss = $derived(scanner.stats.hits.miss);
	let totalHits = $derived(hits300 + hits100 + hits50 + hitsMiss);
</script>

{#snippet progressBar()}
	{#if scanner.status !== 'idle'}
		<div>
			<div
				class="mb-1.5 flex items-end justify-between text-xs font-medium {scanner.status ===
				'failed'
					? 'text-red-400'
					: 'text-gray-400'}"
			>
				<span>
					<span
						class={scanner.status === 'rate_limited'
							? 'animate-pulse text-yellow-400'
							: scanner.status.includes('ing')
								? 'animate-pulse text-pink-400'
								: ''}
					>
						{progressText}
					</span>
					{#if progressDetail}
						<span class="ml-2 block text-gray-400 tablet-sm:inline">{progressDetail}</span>
					{/if}
				</span>
				<span class="text-lg font-bold">{progressPercent}%</span>
			</div>
			<progress
				class="progress h-1.5 w-full bg-gray-800 {scanner.status === 'rate_limited'
					? 'preset-filled-warning-500'
					: scanner.status === 'failed'
						? 'preset-filled-error-500'
						: 'preset-filled-primary-500'}"
				value={progressPercent}
				max="100"
			></progress>
		</div>
	{/if}
{/snippet}

{#snippet simpleList(title: string, items: [string, number][])}
	<section class="min-w-0 rounded-xl border border-[#3C3C3C] bg-[#2A2A2A] p-3 tablet-sm:p-5">
		<h3 class="mb-3 text-sm font-bold text-white">{title}</h3>
		<ul class="space-y-2">
			{#each items as [name, count] (name)}
				<li class="flex items-center justify-between gap-2 text-sm">
					<span class="min-w-0 wrap-anywhere text-gray-200">{name}</span>
					<span class="shrink-0 font-semibold text-gray-300">{formatNumber(count)}</span>
				</li>
			{/each}
		</ul>
	</section>
{/snippet}

{#snippet highlight(label: string, value: string, colour: string)}
	<p class="text-xs text-gray-400">{label}</p>
	<p class="text-lg font-extrabold break-words phone-lg:text-xl {colour}">{value}</p>
{/snippet}

<h2 class="sr-only">{m.analytics_title()}</h2>
<div class="flex flex-col gap-4 text-left">
	<div class="rounded-xl border border-[#3C3C3C] bg-[#2A2A2A] p-4">
		<div class="flex flex-col gap-3 tablet-sm:flex-row tablet-sm:flex-wrap tablet-sm:items-center">
			<p class="text-sm text-gray-300 tablet-sm:mr-auto">
				{m.analytics_processed({
					count: scanner.stats.playCount,
					n: formatNumber(scanner.stats.playCount)
				})}
				· {m.analytics_scanned({
					count: scanner.hashesChecked,
					n: formatNumber(scanner.hashesChecked)
				})}
				{#if scanner.prunedCount > 0}
					<span class="text-emerald-400">
						· {m.analytics_skipped({
							count: scanner.prunedCount,
							n: formatNumber(scanner.prunedCount)
						})}
					</span>
				{/if}
				{#if scanner.source === 'shared'}
					<span class="text-indigo-300">· {m.analytics_shared()}</span>
				{/if}
				{#if scanner.lastUpdated}
					<span>
						· {m.analytics_last_updated({ time: formatRelativeTime(scanner.lastUpdated) })}
					</span>
				{/if}
			</p>

			<label
				class="order-last flex cursor-pointer items-center gap-2 text-sm text-gray-200 select-none tablet-sm:order-none"
				title={m.analytics_ranked_only_hint()}
			>
				<input
					type="checkbox"
					bind:checked={rankedOnly}
					disabled={isScanning}
					class="checkbox size-4 rounded border-[#6A6A6A] bg-[#1E1E1E] text-pink-500 disabled:opacity-50"
				/>
				<span>{m.analytics_ranked_only()}</span>
			</label>

			{#if isScanning}
				<button
					type="button"
					onclick={() => scanner.stop()}
					class="btn preset-filled-error-500 flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold whitespace-nowrap"
				>
					<SquareIcon size={16} class="shrink-0 fill-current" />
					{m.analytics_stop()}
				</button>
			{:else}
				<div class="flex flex-wrap gap-2.5">
					<button
						type="button"
						onclick={() => scanner.start(false, 'quick', top50Plays)}
						class="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold whitespace-nowrap text-white hover:bg-emerald-600"
						title={scanner.stats.playCount > 0 ? m.analytics_sync_hint() : m.analytics_quick_hint()}
					>
						{#if scanner.stats.playCount > 0}
							<RefreshCwIcon size={15} class="shrink-0" /> {m.analytics_sync()}
						{:else}
							<ZapIcon size={16} class="shrink-0" /> {m.analytics_quick()}
						{/if}
					</button>
					<button
						type="button"
						onclick={() => scanner.start(false, 'deep', top50Plays, { rankedOnly })}
						class="btn preset-filled-primary-500 flex flex-1 items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-sm font-bold whitespace-nowrap"
						title={m.analytics_deep_hint()}
					>
						<SearchIcon size={16} class="shrink-0" />
						{m.analytics_deep()}
					</button>
					{#if scanner.stats.playCount > 0}
						<button
							type="button"
							onclick={() => scanner.start(true, 'deep', top50Plays, { rankedOnly })}
							class="shrink-0 cursor-pointer rounded-lg border border-[#4A4A4A] p-2.5 text-gray-200 hover:text-white"
							title={m.analytics_rescan_hint()}
							aria-label={m.analytics_rescan()}
						>
							<RotateCcwIcon size={16} />
						</button>
					{/if}
				</div>
			{/if}
		</div>

		{#if scanner.uploadFailed}
			<p role="alert" class="pt-3 text-xs font-medium text-yellow-400">
				{m.analytics_upload_failed()}
			</p>
		{/if}
	</div>

	{@render progressBar()}

	{#if scanner.stats.playCount > 0}
		<section class="rounded-xl border border-[#3C3C3C] bg-[#2A2A2A] p-4 tablet-sm:p-5">
			<h3 class="mb-3 text-sm font-bold text-white">{m.analytics_highlights()}</h3>
			<div class="grid grid-cols-2 gap-3 tablet-sm:grid-cols-4">
				<div class="min-w-0 rounded-lg bg-[#1E1E1E] p-3">
					{@render highlight(
						m.analytics_total_firsts(),
						formatNumber(scanner.stats.firstPlaces.length),
						'text-yellow-400'
					)}
					<p class="text-xs text-gray-400">
						{rankedFirstsCount}
						{m.analytics_ranked_unit({ count: rankedFirstsCount })} · {unrankedFirstsCount}
						{m.analytics_unranked_unit({ count: unrankedFirstsCount })}
					</p>
				</div>
				<div class="min-w-0 rounded-lg bg-[#1E1E1E] p-3">
					{@render highlight(
						m.analytics_highest_combo(),
						`${formatNumber(scanner.stats.maxCombo)}x`,
						'text-green-400'
					)}
				</div>
				<div class="min-w-0 rounded-lg bg-[#1E1E1E] p-3">
					{@render highlight(
						m.analytics_highest_score(),
						scanner.stats.highestScore ? formatNumber(scanner.stats.highestScore.score) : '—',
						'text-white'
					)}
				</div>
				<div class="min-w-0 rounded-lg bg-[#1E1E1E] p-3">
					{@render highlight(m.analytics_total_hits(), formatNumber(totalHits), 'text-white')}
				</div>
			</div>
		</section>

		<div class="grid grid-cols-1 gap-4 tablet-sm:grid-cols-2">
			<section class="rounded-xl border border-[#3C3C3C] bg-[#2A2A2A] p-4 tablet-sm:p-5">
				<h3 class="mb-3 text-sm font-bold text-white">{m.analytics_grade_spread()}</h3>
				<ul class="grid grid-cols-4 gap-2.5 text-center">
					{#each ['XH', 'SH', 'X', 'S', 'A', 'B', 'C', 'D'] as grade (grade)}
						<li class="rounded-lg bg-[#1E1E1E] py-2.5">
							<LetterRank bright rank={grade} sx="text-xl font-extrabold" />
							<div class="text-xs font-semibold text-gray-200">
								{formatNumber(scanner.stats.grades[grade] ?? 0)}
							</div>
						</li>
					{/each}
				</ul>
			</section>

			<section class="rounded-xl border border-[#3C3C3C] bg-[#2A2A2A] p-4 tablet-sm:p-5">
				<h3 class="mb-3 text-sm font-bold text-white">{m.analytics_accuracy_breakdown()}</h3>
				{#if totalHits > 0}
					{const hits = $derived([
						{ label: '300', count: hits300, bar: 'bg-blue-500' },
						{ label: '100', count: hits100, bar: 'bg-green-500' },
						{ label: '50', count: hits50, bar: 'bg-orange-500' },
						{ label: m.miss(), count: hitsMiss, bar: 'bg-red-500' }
					])}
					<div class="flex h-4 w-full overflow-hidden rounded-full" aria-hidden="true">
						{#each hits as hit (hit.label)}
							<div style="width: {(hit.count / totalHits) * 100}%" class={hit.bar}></div>
						{/each}
					</div>
					<ul
						class="mt-3 flex flex-wrap justify-between gap-x-2 gap-y-2.5 text-xs tablet-sm:flex-col tablet-sm:text-sm"
					>
						{#each hits as hit (hit.label)}
							<li
								class="flex cursor-help items-center justify-between gap-1.5"
								{@attach fromAction(tooltip, () => ({ text: formatNumber(hit.count) }))}
							>
								<span class="flex items-center gap-1.5 text-gray-200">
									<span class="size-2.5 rounded-full {hit.bar}"></span>{hit.label}
								</span>
								<span class="font-bold text-white">
									{formatPercent((hit.count / totalHits) * 100, 1)}
								</span>
							</li>
						{/each}
					</ul>
				{/if}
			</section>
		</div>

		{#if visible}
			<TimelineChart stats={scanner.stats} />
		{/if}

		<div class="grid grid-cols-2 gap-4 tablet-sm:grid-cols-3">
			<section
				class="col-span-2 min-w-0 rounded-xl border border-[#3C3C3C] bg-[#2A2A2A] p-4 tablet-sm:col-span-1 tablet-sm:p-5"
			>
				<div class="mb-3 flex items-center justify-between gap-2">
					<h3 class="text-sm font-bold text-white">{m.analytics_top_mods()}</h3>
					{#if !hasUsableHistoryMods && topMods.length > 0}
						<span
							class="rounded border border-[#3C3C3C] bg-[#1E1E1E] px-1.5 py-0.5 text-[10px] font-medium text-gray-300"
							title={m.analytics_top_50_hint()}
						>
							{m.analytics_top_50()}
						</span>
					{/if}
				</div>
				{#if hasPartialHistoryMods}
					<p class="mb-2 text-[11px] text-amber-300">{m.analytics_mods_partial()}</p>
				{/if}
				<ul class="space-y-3">
					{#each topMods as [modName, stats] (modName)}
						{const icons = $derived(modsOf(modName))}
						<li>
							<div class="flex items-center justify-between gap-2 text-xs">
								<span class="mods flex flex-wrap items-center gap-1 tablet-sm:gap-[5px]">
									{#each icons as mod (mod)}
										{#if ICON_MODS.includes(mod) || mod.startsWith('x')}
											<span class="contents [&>img]:w-7 tablet-sm:[&>img]:w-[34px]">
												<ModIcon {mod} size={34} />
											</span>
										{:else}
											<span class="font-bold text-gray-200">{mod}</span>
										{/if}
									{:else}
										<span class="text-gray-300">{m.analytics_no_mod()}</span>
									{/each}
								</span>
								<span class="shrink-0 text-right">
									<span class="block text-gray-200">
										{m.plays_count({ count: stats.count, n: formatNumber(stats.count) })}
									</span>
									<span class="block font-semibold text-pink-400">
										{stats.avgPp > 0
											? m.analytics_avg_pp({ pp: Math.round(stats.avgPp) })
											: m.unranked()}
									</span>
								</span>
							</div>
							<div class="mt-1 h-1.5 overflow-hidden rounded-full bg-[#1E1E1E]" aria-hidden="true">
								<div
									class="h-full rounded-full bg-indigo-500"
									style="width: {(stats.count / mostUsed) * 100}%"
								></div>
							</div>
						</li>
					{/each}
				</ul>
			</section>

			{@render simpleList(m.analytics_top_artists(), topArtists)}
			{@render simpleList(m.analytics_top_mappers(), topMappers)}
		</div>
	{:else if scanner.status === 'idle'}
		<div class="py-8 text-center text-sm text-gray-400">{m.analytics_empty()}</div>
	{/if}
</div>
