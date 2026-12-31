<script lang="ts">
	import Flags from '#lib/components/tournaments/Flags.svelte';
	import PlayerAvatars from '#lib/components/tournaments/PlayerAvatars.svelte';
	import type { Tournament } from '#lib/models/tournament.ts';
	import { localHref } from '#lib/utils/localHref.ts';
	import { formatStaffRole } from '#lib/utils/tournamentLabels.ts';

	let {
		staff,
		highlightedTarget
	}: { staff: NonNullable<Tournament['staff']>; highlightedTarget: string | null } = $props();
</script>

<!-- One panel on a phone, a row of cards for each role from a tablet up -->
<div
	class="flex flex-col max-tablet-sm:divide-y max-tablet-sm:divide-[#3C3C3C] max-tablet-sm:rounded-xl max-tablet-sm:border max-tablet-sm:border-[#3C3C3C] max-tablet-sm:bg-[#2A2A2A] tablet-sm:gap-6"
>
	{#each staff as group (group.role)}
		<section class="flex flex-col gap-2.5 max-tablet-sm:p-3">
			<h2
				class="flex items-baseline justify-between text-sm font-semibold text-gray-100 tablet-sm:text-base"
			>
				{formatStaffRole(group.role)}
				<span class="text-[13px] font-normal text-gray-400">{group.players.length}</span>
			</h2>
			<ul
				class="flex flex-wrap gap-2 tablet-sm:grid tablet-sm:grid-cols-3 desktop-sm:grid-cols-4 desktop-sm:gap-3"
			>
				{#each group.players as player, i (i)}
					{const highlighted = $derived(
						highlightedTarget !== null && player.username.toLowerCase() === highlightedTarget
					)}
					<li class="flex min-w-0">
						<!-- eslint-disable svelte/no-navigation-without-resolve -- made with localHref() -->
						<svelte:element
							this={player.uid ? 'a' : 'span'}
							href={player.uid ? localHref(`/users/${player.uid}`) : undefined}
							data-highlight={highlighted ? 'true' : undefined}
							class="flex min-h-8 min-w-0 grow items-center gap-2 rounded-lg border bg-[#1E1E1E] px-2.5 text-[13px] font-medium text-white tablet-sm:gap-3 tablet-sm:rounded-xl tablet-sm:bg-[#2A2A2A] tablet-sm:p-2.5 tablet-sm:text-sm tablet-sm:font-semibold {player.uid
								? 'hover:border-pink-400/60 hover:text-pink-300'
								: ''} {highlighted ? 'border-pink-400 ring-1 ring-pink-400' : 'border-[#3C3C3C]'}"
						>
							<span class="hidden tablet-sm:block"><PlayerAvatars players={[player]} /></span>
							<span class="min-w-0 wrap-anywhere tablet-sm:order-1 tablet-sm:grow">
								{player.username}
							</span>
							<span class="order-first flex tablet-sm:order-last">
								<Flags players={[player]} />
							</span>
						</svelte:element>
					</li>
				{/each}
			</ul>
		</section>
	{/each}
</div>
