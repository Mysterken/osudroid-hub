<script lang="ts">
	import SelectBox from '#lib/components/ui/SelectBox.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { formatNumber } from '#lib/utils/format.ts';

	let {
		page,
		totalPages,
		isTotalKnown = true,
		onchange
	}: {
		page: number;
		totalPages: number;
		/** Off where only the next page is known to exist. */
		isTotalKnown?: boolean;
		onchange: (page: number) => void;
	} = $props();

	const pages = $derived(
		Array.from({ length: Math.max(totalPages, page) }, (_, i) => ({
			value: String(i + 1),
			label: isTotalKnown
				? m.page_of({ page: formatNumber(i + 1), total: formatNumber(totalPages) })
				: m.page_number({ page: formatNumber(i + 1) })
		}))
	);
	const BUTTON =
		'h-9 shrink-0 cursor-pointer rounded-[10px] border border-[#3C3C3C] bg-[#2A2A2A] px-3 text-[13px] font-semibold text-white hover:border-[#5A5A5A] disabled:cursor-not-allowed disabled:border-[#333] disabled:text-gray-500 tablet-sm:text-sm';
</script>

<nav
	aria-label={m.pagination_label()}
	class="flex items-center justify-between gap-3 tablet-sm:justify-center"
>
	<button type="button" class={BUTTON} disabled={page <= 1} onclick={() => onchange(page - 1)}>
		{m.pagination_previous()}
	</button>
	<SelectBox
		id="page"
		label={m.pagination_choose()}
		value={String(page)}
		options={pages}
		onchange={(value) => onchange(Number(value))}
	/>
	<button
		type="button"
		class={BUTTON}
		disabled={page >= totalPages}
		onclick={() => onchange(page + 1)}
	>
		{m.pagination_next()}
	</button>
</nav>
