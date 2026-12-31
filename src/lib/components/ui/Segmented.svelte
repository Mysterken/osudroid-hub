<script lang="ts" generics="T extends string">
	let {
		label,
		value,
		options,
		onchange,
		class: className = ''
	}: {
		/** For screen readers: what is chosen here. */
		label: string;
		value: T;
		options: { value: T; label: string }[];
		onchange: (value: T) => void;
		class?: string;
	} = $props();
</script>

<!-- Separate buttons across a phone, one box from a tablet up -->
<div
	role="group"
	aria-label={label}
	class="flex gap-2 tablet-sm:gap-0 tablet-sm:rounded-[10px] tablet-sm:border tablet-sm:border-[#3C3C3C] tablet-sm:bg-[#2A2A2A] tablet-sm:p-0.5 {className}"
>
	{#each options as option (option.value)}
		<button
			type="button"
			aria-pressed={value === option.value}
			onclick={() => onchange(option.value)}
			class="min-h-9 flex-1 cursor-pointer rounded-[10px] border px-3 text-[13px] font-semibold whitespace-nowrap tablet-sm:min-h-7.5 tablet-sm:rounded-lg tablet-sm:border-0 tablet-sm:px-3.5 tablet-sm:text-sm {value ===
			option.value
				? 'border-transparent bg-[#E5E5E5] text-black'
				: 'border-[#3C3C3C] bg-[#2A2A2A] text-gray-200 hover:text-white'}"
		>
			{option.label}
		</button>
	{/each}
</div>
