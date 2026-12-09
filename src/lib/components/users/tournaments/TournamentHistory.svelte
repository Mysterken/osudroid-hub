<script lang="ts">
	import ContentCard from '#lib/components/layouts/ContentCard.svelte';
	import type { PlayerTournamentEntry } from '#lib/models/tournament.ts';
	import { resolve } from '$app/paths';
	import { CalendarIcon, ChevronRightIcon, ShieldIcon, TrophyIcon } from '@lucide/svelte';

	let { entries = [] }: { entries: PlayerTournamentEntry[] } = $props();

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
		<div class="flex items-center justify-between gap-2 mb-4">
			<div class="flex items-center gap-2.5">
				<span
					class="flex items-center justify-center size-8 rounded-lg bg-amber-500/15 text-amber-400"
				>
					<TrophyIcon size={18} />
				</span>
				<div>
					<h2 class="text-lg font-bold text-white leading-tight">Tournament History</h2>
					<p class="text-xs text-gray-400">
						{entries.length} archived {entries.length === 1 ? 'appearance' : 'appearances'}
					</p>
				</div>
			</div>
			<a
				href={resolve('tournaments')}
				class="text-xs font-semibold text-pink-400 hover:text-pink-300 hover:underline flex items-center gap-1"
			>
				All Tournaments
				<ChevronRightIcon size={14} />
			</a>
		</div>

		<div class="grid grid-cols-1 tablet-sm:grid-cols-2 gap-2.5">
			{#each entries as entry (`${entry.slug}-${entry.kind}-${entry.staffRole ?? entry.placement ?? ''}`)}
				<a
					href={resolve(`tournaments/${entry.slug}`)}
					class="group flex items-center justify-between gap-3 p-3 rounded-lg bg-[#1F1F1F] hover:bg-[#262626] border border-[#363636] hover:border-pink-500/40 transition-colors"
				>
					<div class="min-w-0 flex-1">
						<div class="flex items-center gap-2 mb-1">
							<span
								class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-bold border {placementBadgeClasses(
									entry
								)}"
							>
								{#if entry.kind === 'staff'}
									<ShieldIcon size={11} />
									{entry.staffRole}
								{:else}
									{entry.placement}
								{/if}
							</span>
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
							<span class="uppercase">{entry.format}</span>
						</p>
					</div>
					<ChevronRightIcon
						size={16}
						class="text-gray-500 group-hover:text-pink-400 shrink-0 transition-colors"
					/>
				</a>
			{/each}
		</div>
	</ContentCard>
{/if}
