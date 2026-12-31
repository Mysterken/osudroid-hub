<script lang="ts">
	import Flags from '#lib/components/tournaments/Flags.svelte';
	import TeamAvatar from '#lib/components/tournaments/TeamAvatar.svelte';
	import type { TournamentMatch } from '#lib/models/tournament.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { formatMatchDay, formatSchedule, isScheduled, matchStart } from '#lib/utils/matchTime.ts';
	import { formatSideScore, getMatchWinner } from '#lib/utils/tournamentFlags.ts';
	import { EMPTY_PLACE } from '#lib/utils/tournamentPlayers.ts';
	import { TvIcon } from '@lucide/svelte';

	let {
		match,
		now,
		boxed = false,
		onselect
	}: {
		match: TournamentMatch;
		/** For a match to come, once the visitor's time zone is known. */
		now?: number;
		/** In the list, where the name of the match is inside the card and the referee under it. */
		boxed?: boolean;
		onselect: () => void;
	} = $props();

	const RESULTS = {
		wbd: { short: 'WBD', label: m.result_wbd },
		forfeit: { short: 'FF', label: m.result_forfeit },
		dq: { short: 'DQ', label: m.result_dq }
	};

	const winner = $derived(getMatchWinner(match));
	const result = $derived(
		match.resultType && match.resultType !== 'normal' ? RESULTS[match.resultType] : undefined
	);
	const isOpen = $derived(
		!winner && !result && !match.maps?.length && match.scoreA === 0 && match.scoreB === 0
	);
	const when = $derived.by(() => {
		if (now !== undefined && isScheduled(match, now))
			return formatSchedule(matchStart(match)!, now);
		return formatMatchDay(match);
	});
	const sides = $derived([
		{
			side: 'A',
			name: match.teamA,
			uid: match.uidA,
			players: match.playersA,
			country: match.countryA
		},
		{
			side: 'B',
			name: match.teamB,
			uid: match.uidB,
			players: match.playersB,
			country: match.countryB
		}
	] as const);
	const isUndecided = (name: string) => /^(tbd|tba|\?+)$/i.test(name.trim());
</script>

<button
	type="button"
	onclick={onselect}
	class="group relative flex w-full min-w-0 cursor-pointer flex-col text-left {boxed
		? 'h-full gap-1.5 rounded-xl border border-[#3C3C3C] bg-[#2A2A2A] px-3 py-2 hover:border-pink-400/60'
		: 'gap-0.5'}"
>
	<span
		class="flex min-h-4.5 w-full items-center justify-between gap-2 text-xs text-gray-300 {boxed
			? ''
			: 'px-0.5'}"
	>
		<span class="shrink-0">{match.id ?? match.round}</span>
		<span class="flex min-w-0 items-center gap-1.5">
			{#if result}
				<span
					class="rounded bg-[#E5E5E5] px-1 text-[11px] font-bold text-black"
					title={result.label()}
				>
					{result.short}
				</span>
			{/if}
			{#if match.vodUrl}
				<TvIcon size={13} class="shrink-0 text-red-400" aria-label={m.match_watch_vod()} />
			{/if}
			<span class="truncate" title={match.date}>
				{[match.maps?.length && m.maps_count({ count: match.maps.length }), when]
					.filter(Boolean)
					.join(' · ')}
			</span>
		</span>
	</span>
	<span
		class="flex w-full flex-col text-[13px] {boxed
			? 'gap-1 tablet-sm:text-sm'
			: 'divide-y divide-[#3C3C3C] rounded-lg border border-[#3C3C3C] bg-[#2A2A2A] group-hover:border-pink-400/60'}"
	>
		{#each sides as { side, name, uid, players, country } (side)}
			{const won = $derived(winner === side)}
			{const known = $derived(players?.length ? players : uid ? [{ username: name, uid }] : [])}
			<span class="flex min-h-8 min-w-0 items-center gap-2 {boxed ? '' : 'px-2'}">
				{#if known.length}
					<TeamAvatar players={known} teamName={name} size={boxed ? 'card' : 'xs'} />
				{:else}
					<span class="shrink-0 bg-[#3C3C3C] {boxed ? 'size-7 rounded-md' : 'size-5.5 rounded'}"
					></span>
				{/if}
				<Flags players={known} countryCode={country} />
				<span
					class="line-clamp-2 min-w-0 grow leading-tight wrap-anywhere {won
						? 'font-bold text-white'
						: winner || EMPTY_PLACE.test(name.trim())
							? 'text-gray-400'
							: 'text-gray-100'}"
				>
					{isUndecided(name) ? m.match_undecided() : name}
				</span>
				<span
					class="grid h-5.5 min-w-5.5 shrink-0 place-items-center rounded px-1 tabular-nums {won
						? 'bg-[#E5E5E5] font-bold text-black'
						: 'text-gray-300'}"
				>
					{isOpen ? '–' : formatSideScore(match, side)}
				</span>
			</span>
		{/each}
	</span>
	{#if boxed && match.referee}
		<span class="text-xs text-gray-400">{m.referee()}: {match.referee}</span>
	{/if}
</button>
