<script module lang="ts">
	export interface ColumnDef {
		key: string;
		label: string;
		/** Alignment, width and the screen sizes it shows at. */
		class?: string;
		/** The order of the rows is this column's. */
		sorted?: boolean;
		/** Orders the rows by this column. */
		onSort?: () => void;
		/** On phones, a second sort button before this one. */
		phoneBefore?: ColumnDef;
	}
</script>

<script lang="ts" generics="TRow">
	import { ArrowDownIcon, LoaderCircle } from '@lucide/svelte';
	import type { Snippet } from 'svelte';

	interface Props {
		label: string;
		rows: TRow[];
		columns: ColumnDef[];
		isLoading: boolean;
		error?: string | null;
		emptyMessage: string;
		loadingMessage: string;
		/** On phones the header is only read out, unless rows can be sorted there. */
		phoneHeader?: boolean;
		row: Snippet<[TRow, number]>;
		getRowKey: (row: TRow) => string | number;
	}

	let {
		label,
		rows,
		columns,
		isLoading,
		error = null,
		emptyMessage,
		loadingMessage,
		phoneHeader = false,
		row: rowSnippet,
		getRowKey
	}: Props = $props();

	const hasRows = $derived(rows.length > 0 && !error);
</script>

{#snippet sortButton(col: ColumnDef)}
	<button
		type="button"
		onclick={col.onSort}
		class="inline-flex h-9 cursor-pointer items-center gap-1 border-b-2 pt-0.5 {col.sorted
			? 'border-pink-600 text-white'
			: 'border-transparent hover:text-white'}"
	>
		{col.label}
		{#if col.sorted}<ArrowDownIcon size={13} aria-hidden="true" />{/if}
	</button>
{/snippet}

<div class="overflow-hidden rounded-xl border border-[#3C3C3C] bg-[#2A2A2A]" aria-busy={isLoading}>
	<table class="w-full transition-opacity {isLoading && hasRows ? 'opacity-50' : ''}">
		<caption class="sr-only">{label}</caption>
		<thead class={phoneHeader ? '' : 'max-tablet-sm:sr-only'}>
			<tr class="border-b border-[#3C3C3C] text-xs text-gray-400 tablet-sm:text-[13px]">
				{#each columns as col (col.key)}
					<th
						scope="col"
						aria-sort={col.sorted ? 'descending' : undefined}
						class="h-9 px-1.5 font-semibold whitespace-nowrap tablet-sm:h-10 {col.class ??
							'text-left'}"
					>
						{#if col.onSort}
							{#if col.phoneBefore}
								<span class="mr-3 tablet-sm:hidden">{@render sortButton(col.phoneBefore)}</span>
							{/if}
							{@render sortButton(col)}
						{:else if col.sorted}
							<span class="inline-flex items-center gap-1 text-white">
								{col.label}<ArrowDownIcon size={13} aria-hidden="true" />
							</span>
						{:else}
							{col.label}
						{/if}
					</th>
				{/each}
			</tr>
		</thead>
		<tbody>
			{#if hasRows}
				{#each rows as r, i (getRowKey(r))}
					{@render rowSnippet(r, i)}
				{/each}
			{:else}
				<tr>
					<td colspan={columns.length} class="px-4 py-16 text-center text-sm text-gray-400">
						{#if isLoading}
							<span class="inline-flex items-center gap-3">
								<LoaderCircle size={20} class="animate-spin text-pink-400" />
								{loadingMessage}
							</span>
						{:else if error}
							<span class="text-red-400">{error}</span>
						{:else}
							{emptyMessage}
						{/if}
					</td>
				</tr>
			{/if}
		</tbody>
	</table>
</div>
