<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import type { LeaderboardPlayer } from '#lib/services/leaderboardService.ts';
	import { formatCompact, formatNumber, formatPercent } from '#lib/utils/format.ts';
	import { getRankSquare } from '#lib/utils/leaderboard.ts';
	import { localHref } from '#lib/utils/localHref.ts';
	import { getPlayerAvatarUrl } from '#lib/utils/user.ts';

	let { player, rank, byScore }: { player: LeaderboardPlayer; rank: number; byScore: boolean } =
		$props();
</script>

<a
	href={localHref(`/users/${player.userId}`)}
	class="relative flex h-full min-w-0 flex-col items-center gap-1.5 overflow-hidden rounded-xl border border-[#3C3C3C] bg-[#2A2A2A] px-2 pt-2.5 pb-2 text-center transition-colors hover:border-pink-400/60 tablet-sm:flex-row tablet-sm:gap-3 tablet-sm:p-4 tablet-lg:gap-4 tablet-sm:text-left"
>
	<span
		class="absolute top-0 left-0 z-10 grid size-5 place-items-center rounded-br-md text-[11px] font-bold tablet-sm:size-6 tablet-sm:text-xs {getRankSquare(
			rank
		)}"
	>
		{rank}
	</span>
	<img
		src={getPlayerAvatarUrl(player.userId, 256)}
		alt=""
		class="size-14 shrink-0 rounded-lg bg-[#3C3C3C] object-cover tablet-sm:size-16 tablet-lg:size-20"
	/>
	<span class="flex min-w-0 flex-col gap-0.5">
		<span
			class="flex items-center justify-center gap-1.5 text-[13px] leading-tight font-semibold text-white tablet-sm:justify-start tablet-sm:text-[15px]"
		>
			{#if player.country}
				<span class="fi fi-{player.country.toLowerCase()} shrink-0 rounded-xs"></span>
			{/if}
			<span class="min-w-0 wrap-anywhere">{player.username}</span>
		</span>
		<span class="text-[15px] font-bold text-white tablet-sm:text-xl">
			{#if byScore}
				<!-- Too long for a third of a phone -->
				<span class="tablet-lg:hidden">{formatCompact(player.score ?? 0)}</span>
				<span class="hidden text-lg tablet-lg:inline">{formatNumber(player.score ?? 0)}</span>
			{:else}
				{formatNumber(player.pp ?? 0)}pp
			{/if}
		</span>
		<span class="text-[11px] text-gray-400 tablet-sm:text-xs">
			<span class="tablet-sm:mr-2">{formatPercent(player.accuracy)}</span>
			<span class="hidden whitespace-nowrap tablet-sm:inline-block">
				{m.plays_count({ count: player.playcount, n: formatNumber(player.playcount) })}
			</span>
		</span>
	</span>
</a>
