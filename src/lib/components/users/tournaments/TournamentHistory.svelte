<script lang="ts">
	import GradeBadge from '#lib/components/tournaments/GradeBadge.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import {
		formatPlacement,
		formatStaffRole,
		formatTournamentFormat
	} from '#lib/utils/tournamentLabels.ts';
	import ContentCard from '#lib/components/layouts/ContentCard.svelte';
	import type { PlayerTournamentEntry } from '#lib/models/tournament.ts';
	import { localHref } from '#lib/utils/localHref.ts';
	import {
		CalendarIcon,
		ChevronDownIcon,
		ChevronRightIcon,
		ShieldIcon,
		TrophyIcon
	} from '@lucide/svelte';

	let {
		entries = [],
		username
	}: {
		entries: PlayerTournamentEntry[];
		username?: string;
	} = $props();

	let isOpen = $state(false);

	const titleCount = $derived(
		entries.filter((e) => e.kind === 'player' && e.placementRank === 1).length
	);
	const podiumCount = $derived(
		entries.filter((e) => e.kind === 'player' && (e.placementRank ?? 999) <= 3).length
	);
	const staffCount = $derived(entries.filter((e) => e.kind === 'staff').length);

	function buildEntryHref(entry: PlayerTournamentEntry): string {
		const base = localHref(`/tournaments/${entry.slug}`);
		const name = entry.highlightName ?? username;
		const target = name ? `=${encodeURIComponent(name)}` : '';
		return entry.kind === 'staff'
			? `${base}?tab=staff#staff${target}`
			: `${base}#standings${target}`;
	}

	function placementBadgeClasses(entry: PlayerTournamentEntry): string {
		if (entry.kind === 'staff') {
			return 'bg-purple-500/20 text-purple-300 border-purple-500/40';
		}
		if (entry.placementRank === 1) {
			return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
		}
		if (entry.placementRank === 2) {
			return 'bg-slate-400/20 text-slate-200 border-slate-400/40';
		}
		if (entry.placementRank === 3) {
			return 'bg-orange-600/20 text-orange-300 border-orange-500/40';
		}
		return 'bg-pink-500/15 text-pink-300 border-pink-500/30';
	}
</script>

{#if entries.length > 0}
	<ContentCard sx="text-left">
		<div class="flex flex-wrap items-center justify-between gap-3">
			<button
				type="button"
				onclick={() => (isOpen = !isOpen)}
				aria-expanded={isOpen}
				class="flex-1 min-w-0 flex items-center justify-between gap-3 text-left cursor-pointer group"
			>
				<div class="flex items-center gap-2.5 min-w-0">
					<span
						class="flex items-center justify-center size-8 rounded-lg bg-amber-500/15 text-amber-400 shrink-0"
					>
						<TrophyIcon size={18} />
					</span>
					<div class="min-w-0">
						<div class="flex flex-wrap items-center gap-2">
							<h2
								class="text-lg font-bold text-white leading-tight group-hover:text-pink-300 transition-colors"
							>
								{m.tournament_history()}
							</h2>
							<span class="px-2 py-0.5 rounded-md bg-white/10 text-xs font-bold text-gray-200">
								{entries.length}
							</span>
						</div>
						<p class="text-xs text-gray-400 truncate mt-0.5">
							{m.appearances_count({ count: entries.length })}
							{#if titleCount > 0}
								· <span class="text-amber-300 font-semibold">
									{m.titles_count({ count: titleCount })}
								</span>
							{/if}
							{#if podiumCount > 0}
								· {m.podiums_count({ count: podiumCount })}
							{/if}
							{#if staffCount > 0}
								· {m.staff_count({ count: staffCount })}
							{/if}
						</p>
					</div>
				</div>
				<ChevronDownIcon
					size={18}
					class="text-gray-400 group-hover:text-white shrink-0 transition-transform duration-200 {isOpen
						? 'rotate-180'
						: ''}"
				/>
			</button>

			<a
				href={localHref('/tournaments')}
				class="text-xs font-semibold text-pink-400 hover:text-pink-300 hover:underline flex items-center gap-1 shrink-0"
			>
				{m.all_tournaments()}
				<ChevronRightIcon size={14} />
			</a>
		</div>

		{#if isOpen}
			<div
				class="grid grid-cols-1 tablet-sm:grid-cols-2 gap-2.5 mt-4 pt-4 border-t border-white/10"
			>
				{#each entries as entry (`${entry.slug}-${entry.kind}-${entry.staffRole ?? entry.placement ?? ''}`)}
					<a
						href={buildEntryHref(entry)}
						class="group relative overflow-hidden flex items-center justify-between gap-3 p-3 rounded-lg bg-[#1F1F1F] hover:bg-[#262626] border border-[#363636] hover:border-pink-500/40 transition-colors"
					>
						{#if entry.bannerUrl}
							<img
								src={entry.bannerUrl}
								alt=""
								aria-hidden="true"
								class="absolute inset-0 w-full h-full object-cover object-center opacity-20 group-hover:opacity-30 transition-opacity duration-200"
								loading="lazy"
							/>
							<div
								class="absolute inset-0 bg-gradient-to-r from-[#1F1F1F] via-[#1F1F1F]/90 to-[#1F1F1F]/50"
							></div>
						{/if}
						<div class="relative z-10 min-w-0 flex-1">
							<div class="flex flex-wrap items-center gap-2 mb-1">
								<span
									class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-bold border {placementBadgeClasses(
										entry
									)}"
								>
									{#if entry.kind === 'staff'}
										<ShieldIcon size={11} />
										{formatStaffRole(entry.staffRole ?? '')}
									{:else}
										{entry.participantCount
											? m.placement_of_field({
													placement: formatPlacement(entry.placement ?? ''),
													total: entry.participantCount
												})
											: formatPlacement(entry.placement ?? '')}
									{/if}
								</span>
								{#if entry.grade}
									<GradeBadge grade={entry.grade} tier={entry.gradeTier ?? 0} />
								{/if}
								{#if entry.teamName}
									<span class="text-xs text-gray-400 truncate">({entry.teamName})</span>
								{/if}
							</div>
							<p
								class="text-sm font-semibold text-white group-hover:text-pink-300 transition-colors truncate"
							>
								{entry.name}
							</p>
							<p class="text-xs text-gray-500 flex items-center gap-1.5 mt-0.5">
								<CalendarIcon size={11} />
								<span>{entry.year}</span>
								<span>•</span>
								<span class="uppercase">{formatTournamentFormat(entry.format)}</span>
							</p>
						</div>
						<ChevronRightIcon
							size={16}
							class="relative z-10 text-gray-500 group-hover:text-pink-400 shrink-0 transition-colors"
						/>
					</a>
				{/each}
			</div>
		{/if}
	</ContentCard>
{/if}
