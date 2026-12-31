<script lang="ts">
	import type { TournamentStanding } from '#lib/models/tournament.ts';
	import { m } from '#lib/paraglide/messages.js';

	let { entry }: { entry: Pick<TournamentStanding, 'seed' | 'players'> } = $props();
</script>

{#if entry.seed}
	{Number(entry.seed) ? m.seed_value({ seed: entry.seed }) : entry.seed}
{/if}
{#if entry.players[0]?.rank}
	<span title={m.standings_seed_rank()}>#{entry.players[0].rank}</span>
{/if}
