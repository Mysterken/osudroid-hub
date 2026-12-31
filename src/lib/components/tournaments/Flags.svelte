<script lang="ts">
	import type { TournamentFormat, TournamentPlayer } from '#lib/models/tournament.ts';
	import { resolveTeamCountryDisplay } from '#lib/utils/tournamentFlags.ts';

	let {
		players,
		countryCode,
		country,
		format
	}: {
		players?: Pick<TournamentPlayer, 'country' | 'countryCode'>[];
		countryCode?: string;
		country?: string;
		format?: TournamentFormat;
	} = $props();

	const shown = $derived(resolveTeamCountryDisplay(players, countryCode, country, format));
</script>

{#if shown.codes.length}
	<span class="inline-flex shrink-0 items-center gap-1" title={shown.tooltip}>
		{#each shown.codes as code (code)}
			<span class="fi fi-{code.toLowerCase()} rounded-xs"></span>
		{/each}
		<span class="sr-only">{shown.tooltip}</span>
	</span>
{/if}
