<script lang="ts">
	import TeamAvatar from '#lib/components/tournaments/TeamAvatar.svelte';
	import type { TournamentPlayer } from '#lib/models/tournament.ts';
	import { getPlayerAvatarUrl } from '#lib/utils/user.ts';

	let {
		players,
		large = false,
		medium = false,
		small = false
	}: {
		players: Pick<TournamentPlayer, 'uid' | 'username'>[];
		/** Side by side for the top 3, else partly over each other. */
		large?: boolean;
		/** For a top 3 row of a table. */
		medium?: boolean;
		/** For a table row. */
		small?: boolean;
	} = $props();

	const size = $derived(
		large
			? 'size-7 tablet-sm:size-9 desktop-sm:size-14'
			: medium
				? 'size-11'
				: small
					? 'size-7'
					: 'size-9'
	);
</script>

<!-- The names stand next to this, so the pictures say nothing new -->
<span class="flex shrink-0 {large ? 'gap-1 tablet-sm:gap-1.5' : ''}" aria-hidden="true">
	{#if players.length > 2}
		<TeamAvatar {players} size={large ? 'lg' : small ? 'sm' : 'md'} />
	{:else}
		{#each players as { uid, username }, i (i)}
			{const shape = $derived(
				`${size} shrink-0 rounded-lg bg-[#3C3C3C] ${
					!large && i ? '-ml-3 ring-2 ring-[#2A2A2A]' : ''
				}`
			)}
			{#if uid}
				<img
					src={getPlayerAvatarUrl(uid, 128)}
					alt=""
					loading="lazy"
					class="object-cover {shape}"
				/>
			{:else}
				<span class="grid place-items-center text-sm font-bold text-gray-300 {shape}">
					{username.trim().slice(0, 1).toUpperCase() || '?'}
				</span>
			{/if}
		{/each}
	{/if}
</span>
