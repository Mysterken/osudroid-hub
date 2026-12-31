<script lang="ts">
	import { formatTournamentFormat, formatTournamentStatus } from '#lib/utils/tournamentLabels.ts';

	let { format, status, shortName }: { format: string; status?: string; shortName?: string } =
		$props();

	const STATUS: Record<string, string> = {
		upcoming: 'border-sky-400 text-sky-300',
		ongoing: 'border-yellow-400 text-yellow-300',
		completed: 'border-emerald-500 text-emerald-400'
	};
	const TAG = 'rounded-md border bg-[#1E1E1E]/85 px-2 py-0.5 font-semibold';
</script>

<span class="flex flex-wrap items-center gap-1.5 text-xs">
	{#if shortName}<span class="{TAG} border-[#555] text-white">{shortName}</span>{/if}
	<span class="{TAG} border-[#555] text-gray-200 first-letter:uppercase">
		{formatTournamentFormat(format)}
	</span>
	{#if status}
		<span class="{TAG} inline-block first-letter:uppercase {STATUS[status] ?? STATUS.completed}">
			{formatTournamentStatus(status)}
		</span>
	{/if}
</span>
