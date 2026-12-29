<script lang="ts">
	import GradeBadge from '#lib/components/tournaments/GradeBadge.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import {
		formatPlacementFull,
		formatStaffRole,
		formatTournamentFormat
	} from '#lib/utils/tournamentLabels.ts';
	import type { PlayerTournamentEntry } from '#lib/models/tournament.ts';
	import { byNewestEvent } from '#lib/utils/eventDate.ts';
	import { localHref } from '#lib/utils/localHref.ts';
	import { ChevronRightIcon, ShieldIcon } from '@lucide/svelte';

	let {
		entries = [],
		username
	}: {
		entries: PlayerTournamentEntry[];
		username?: string;
	} = $props();

	const played = $derived(entries.filter((e) => e.kind === 'player').sort(byNewestEvent));
	const staffed = $derived(entries.filter((e) => e.kind === 'staff').sort(byNewestEvent));
	const tournamentCount = $derived(new Set(entries.map((e) => e.slug)).size);

	const titleCount = $derived(played.filter((e) => e.placementRank === 1).length);
	const podiumCount = $derived(played.filter((e) => (e.placementRank ?? 999) <= 3).length);

	const groups = $derived(
		[
			{ id: 'played', title: m.tournament_group_played(), entries: played },
			{ id: 'staff', title: m.tournament_group_staff(), entries: staffed }
		].filter((group) => group.entries.length)
	);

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

<div class="text-left">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<div>
			<h2 class="text-lg font-bold text-white">
				{m.tournaments_count({ count: tournamentCount })}
			</h2>
			<p class="text-xs text-gray-400">
				{m.tournaments_played_count({ count: played.length })}, {m.tournaments_as_staff_count({
					count: staffed.length
				})}
				{#if titleCount > 0}
					· <span class="font-semibold text-amber-300">
						{m.titles_count({ count: titleCount })}
					</span>
				{/if}
				{#if podiumCount > 0}
					· {m.podiums_count({ count: podiumCount })}
				{/if}
			</p>
		</div>
		<a
			href={localHref('/tournaments')}
			class="flex items-center gap-1 text-sm font-semibold text-pink-400 hover:text-pink-300"
		>
			{m.all_tournaments()}
			<ChevronRightIcon size={16} aria-hidden="true" />
		</a>
	</div>

	{#each groups as group (group.id)}
		<h3 class="mt-4 mb-2 text-xs font-bold tracking-wider text-gray-400 uppercase">
			{group.title}
			<span class="font-normal">{group.entries.length}</span>
		</h3>
		<ul class="grid grid-cols-1 gap-2.5 tablet-sm:grid-cols-2">
			{#each group.entries as entry (`${entry.slug}-${entry.kind}-${entry.staffRole ?? entry.placement ?? ''}`)}
				<li class="min-w-0">
					<a
						href={buildEntryHref(entry)}
						class="group relative flex h-full items-center gap-3 overflow-hidden rounded-lg border border-[#3C3C3C] bg-[#222] p-3 transition-colors hover:border-pink-500/50"
					>
						{#if entry.bannerUrl}
							<img
								src={entry.bannerUrl}
								alt=""
								aria-hidden="true"
								class="absolute inset-0 size-full object-cover opacity-45 transition-opacity group-hover:opacity-55"
								loading="lazy"
							/>
							<div
								class="absolute inset-0 bg-linear-to-r from-black/85 via-black/60 to-black/20"
							></div>
						{/if}
						<div class="relative min-w-0 flex-1">
							<div class="mb-1 flex flex-wrap items-center gap-2">
								<span
									class="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold {placementBadgeClasses(
										entry
									)}"
								>
									{#if entry.kind === 'staff'}
										<ShieldIcon size={11} />
										{formatStaffRole(entry.staffRole ?? '')}
									{:else}
										{entry.participantCount
											? m.placement_of_field({
													placement: formatPlacementFull(entry.placement ?? ''),
													total: entry.participantCount
												})
											: formatPlacementFull(entry.placement ?? '')}
									{/if}
								</span>
								{#if entry.grade}
									<GradeBadge grade={entry.grade} tier={entry.gradeTier ?? 0} />
								{/if}
								{#if entry.teamName}
									<span class="min-w-0 text-xs wrap-anywhere text-gray-300">
										{m.tournament_with_team({ team: entry.teamName })}
									</span>
								{/if}
							</div>
							<p class="text-sm font-bold wrap-anywhere text-white group-hover:text-pink-300">
								{entry.name}
							</p>
							<p class="mt-0.5 text-xs text-gray-200">
								{entry.year} · {formatTournamentFormat(entry.format)}
							</p>
						</div>
						<ChevronRightIcon
							size={18}
							class="relative shrink-0 text-gray-300 group-hover:text-pink-400"
						/>
					</a>
				</li>
			{/each}
		</ul>
	{/each}
</div>
