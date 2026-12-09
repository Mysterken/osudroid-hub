<script lang="ts">
	import type { HallOfFameEntry } from '#lib/models/tournament.ts';
	import { resolve } from '$app/paths';
	import { getPlayerAvatarUrl } from '#lib/utils/user.ts';
	import { CrownIcon, MedalIcon } from '@lucide/svelte';

	let { entries = [] }: { entries: HallOfFameEntry[] } = $props();
</script>

{#if entries.length > 0}
	<section class="bg-[#2A2A2A] border border-[#3C3C3C] rounded-2xl p-5">
		<div class="flex items-center justify-between gap-2 mb-4">
			<div class="flex items-center gap-2.5">
				<span
					class="flex items-center justify-center size-8 rounded-lg bg-amber-500/20 text-amber-400"
				>
					<CrownIcon size={18} />
				</span>
				<div>
					<h2 class="text-lg font-bold text-white leading-tight">All-Time Hall of Fame</h2>
					<p class="text-xs text-gray-400">
						Most decorated osu!droid tournament competitors across archived editions
					</p>
				</div>
			</div>
		</div>

		<div class="grid grid-cols-1 tablet-sm:grid-cols-2 desktop-sm:grid-cols-4 gap-3">
			{#each entries.slice(0, 8) as entry, idx (entry.uid ?? entry.username)}
				<div
					class="flex items-center gap-3 p-3 rounded-xl bg-[#1F1F1F] border {idx === 0
						? 'border-amber-500/50'
						: 'border-[#353535]'} hover:border-pink-500/40 transition-colors"
				>
					<span
						class="text-sm font-extrabold w-5 text-center shrink-0 {idx === 0
							? 'text-amber-400'
							: idx === 1
								? 'text-slate-300'
								: idx === 2
									? 'text-orange-400'
									: 'text-gray-500'}"
					>
						#{idx + 1}
					</span>

					{#if entry.uid}
						<img
							src={getPlayerAvatarUrl(entry.uid, 128)}
							alt={entry.username}
							class="size-10 rounded-xl object-cover bg-gray-800 shrink-0"
							loading="lazy"
						/>
					{/if}

					<div class="min-w-0 flex-1">
						<div class="flex items-center gap-1.5">
							{#if entry.countryCode}
								<span class="fi fi-{entry.countryCode.toLowerCase()} rounded-xs shrink-0"></span>
							{/if}
							{#if entry.uid}
								<a
									href={resolve(`users/${entry.uid}`)}
									class="text-sm font-bold text-white hover:text-pink-300 truncate"
								>
									{entry.username}
								</a>
							{:else}
								<span class="text-sm font-bold text-white truncate">{entry.username}</span>
							{/if}
						</div>

						<div class="flex items-center gap-2.5 text-[11px] text-gray-400 mt-0.5">
							{#if entry.titles > 0}
								<span class="text-amber-300 font-semibold flex items-center gap-0.5">
									<CrownIcon size={11} />
									{entry.titles}
									{entry.titles === 1 ? 'title' : 'titles'}
								</span>
							{/if}
							<span class="flex items-center gap-0.5">
								<MedalIcon size={11} class="text-slate-300" />
								{entry.podiums} podiums
							</span>
							<span>{entry.appearances} played</span>
						</div>
					</div>
				</div>
			{/each}
		</div>
	</section>
{/if}
