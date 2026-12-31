<script lang="ts">
	import { ChevronDownIcon } from '@lucide/svelte';
	import type { Component } from 'svelte';

	let {
		id,
		label,
		value,
		options,
		onchange,
		Icon,
		class: className = ''
	}: {
		id: string;
		/** For screen readers: the chosen option says what the field is. */
		label: string;
		value: string;
		options: { value: string; label: string }[];
		onchange: (value: string) => void;
		Icon?: Component<{ size?: number; class?: string }>;
		class?: string;
	} = $props();
</script>

<span class="relative inline-flex min-w-0 items-center {className}">
	{#if Icon}
		<Icon size={16} class="pointer-events-none absolute left-3 text-gray-400" />
	{/if}
	<select
		{id}
		{value}
		aria-label={label}
		onchange={(event) => onchange(event.currentTarget.value)}
		class="h-9 w-full cursor-pointer appearance-none truncate rounded-[10px] border border-[#3C3C3C] bg-[#2A2A2A] bg-none py-0 pr-9 text-[13px] font-semibold text-gray-100 hover:border-[#5A5A5A] tablet-sm:text-sm {Icon
			? 'pl-9'
			: 'pl-3'}"
	>
		{#each options as option (option.value)}
			<option value={option.value}>{option.label}</option>
		{/each}
	</select>
	<ChevronDownIcon size={16} class="pointer-events-none absolute right-3 text-gray-400" />
</span>
