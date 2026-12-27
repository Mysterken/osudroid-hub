<script lang="ts">
	import { formatDate } from '#lib/utils/format.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { formatTournamentFormat, formatTournamentStatus } from '#lib/utils/tournamentLabels.ts';
	import { CalendarIcon, LayersIcon, SwordsIcon, UsersIcon } from '@lucide/svelte';
	import type { Snippet } from 'svelte';

	let {
		shortName,
		name,
		format,
		status,
		startDate,
		endDate,
		bannerUrl,
		accentColor = '#ec4899',
		compact = false,
		participantCount,
		mappoolCount,
		matchCount,
		actions
	}: {
		shortName: string;
		name: string;
		format: string;
		status: string;
		startDate: string;
		endDate?: string;
		bannerUrl?: string;
		accentColor?: string;
		compact?: boolean;
		participantCount?: number;
		mappoolCount?: number;
		matchCount?: number;
		actions?: Snippet;
	} = $props();

	let imageError = $state(false);
	let showCover = $derived(Boolean(bannerUrl && !imageError));
	let resolvedBannerUrl = $derived(
		compact && bannerUrl?.endsWith('/covers/cover@2x.jpg')
			? bannerUrl.replace('/covers/cover@2x.jpg', '/covers/cover.jpg')
			: bannerUrl
	);

	function statusColor(s: string): string {
		if (s === 'upcoming') return 'bg-sky-500/20 text-sky-300 border-sky-400/40';
		if (s === 'ongoing') return 'bg-amber-500/20 text-amber-300 border-amber-400/40';
		return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35';
	}
</script>

<div
	class="relative overflow-hidden bg-[#1D1D24] {compact
		? 'rounded-t-2xl p-5 min-h-[140px]'
		: 'rounded-2xl border border-[#3C3C3C] p-6 tablet-sm:p-8 min-h-[190px]'} flex flex-col justify-end"
>
	{#if showCover}
		<img
			src={resolvedBannerUrl}
			alt={m.tournament_banner_alt({ name })}
			class="absolute inset-0 w-full h-full object-cover object-center opacity-50 transition-opacity duration-300"
			onerror={() => (imageError = true)}
			decoding="async"
			loading="lazy"
		/>
	{:else}
		<div
			class="absolute inset-0 opacity-90"
			style="background: radial-gradient(circle at 85% 20%, {accentColor}38 0%, transparent 55%), linear-gradient(135deg, #241928 0%, #17171f 60%, #121218 100%);"
		></div>
		<svg
			class="absolute right-0 top-0 h-full w-1/2 opacity-15 pointer-events-none"
			viewBox="0 0 200 120"
			preserveAspectRatio="none"
			aria-hidden="true"
		>
			<polygon points="80,0 200,0 200,120 40,120" fill={accentColor} />
			<circle cx="155" cy="40" r="32" fill="none" stroke="white" stroke-width="1.5" />
		</svg>
	{/if}

	<div
		class="absolute inset-0 bg-gradient-to-t from-[#141419] via-[#141419]/75 to-[#141419]/25"
	></div>

	<div
		class="relative z-10 flex flex-col {compact
			? ''
			: 'tablet-lg:flex-row tablet-lg:items-end justify-between'} gap-4"
	>
		<div class="min-w-0">
			<div class="flex flex-wrap items-center gap-2 mb-2">
				<span
					class="px-2.5 py-0.5 rounded-md text-xs font-extrabold bg-pink-500/20 text-pink-200 border border-pink-400/40 backdrop-blur-xs"
				>
					{shortName}
				</span>
				<span
					class="px-2 py-0.5 rounded-md text-xs font-semibold uppercase bg-black/40 text-gray-200 border border-white/15"
				>
					{formatTournamentFormat(format)}
				</span>
				<span
					class="px-2 py-0.5 rounded-md text-xs font-semibold inline-block first-letter:uppercase border {statusColor(
						status
					)}"
				>
					{formatTournamentStatus(status)}
				</span>
			</div>

			{#if compact}
				<h2 class="text-xl font-extrabold text-white drop-shadow-md leading-snug">{name}</h2>
			{:else}
				<h1 class="text-2xl tablet-sm:text-4xl font-extrabold text-white drop-shadow-md">
					{name}
				</h1>
			{/if}

			<div
				class="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-xs tablet-sm:text-sm text-gray-300"
			>
				<span class="flex items-center gap-1.5">
					<CalendarIcon size={13} class="text-pink-400" />
					{formatDate(startDate)}{endDate ? ` → ${formatDate(endDate)}` : ''}
				</span>
				{#if participantCount !== undefined}
					<span class="flex items-center gap-1.5">
						<UsersIcon size={13} class="text-sky-400" />
						{m.tournament_players({ count: participantCount })}
					</span>
				{/if}
				{#if mappoolCount !== undefined && mappoolCount > 0}
					<span class="flex items-center gap-1.5">
						<LayersIcon size={13} class="text-amber-400" />
						{m.maps_count({ count: mappoolCount })}
					</span>
				{/if}
				{#if matchCount !== undefined && matchCount > 0}
					<span class="flex items-center gap-1.5">
						<SwordsIcon size={13} class="text-emerald-400" />
						{m.tournament_matches({ count: matchCount })}
					</span>
				{/if}
			</div>
		</div>

		{#if actions}
			<div class="flex flex-wrap gap-2 shrink-0">
				{@render actions()}
			</div>
		{/if}
	</div>
</div>
