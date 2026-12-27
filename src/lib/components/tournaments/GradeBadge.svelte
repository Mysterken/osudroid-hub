<script lang="ts">
	let {
		grade,
		tier
	}: {
		grade: string;
		/** Position among the event's grades, best first; picks the colour. */
		tier: number;
	} = $props();

	// The name is always written, so a colour only helps to see the groups
	const COLORS = [
		'bg-amber-400/20 text-amber-200 border-amber-300/60',
		'bg-fuchsia-500/20 text-fuchsia-200 border-fuchsia-400/50',
		'bg-sky-500/20 text-sky-200 border-sky-400/50',
		'bg-emerald-500/20 text-emerald-200 border-emerald-400/50',
		'bg-violet-500/20 text-violet-200 border-violet-400/50',
		'bg-white/10 text-gray-200 border-white/30'
	];
</script>

<span
	class="inline-block px-1.5 py-0.5 rounded border text-[11px] leading-tight font-semibold whitespace-nowrap {COLORS[
		tier % COLORS.length
	]}"
>
	{grade}
</span>
