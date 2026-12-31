<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	let { steps = [5, 25, 50], totalItems = 50, itemsToShow = $bindable(5) } = $props();
	let currentStep = $state(0);

	function showMore() {
		if (currentStep < steps.length - 1) {
			currentStep += 1;
		}
	}

	$effect(() => {
		itemsToShow = steps[currentStep];
	});
</script>

{#if itemsToShow < totalItems}
	<button
		type="button"
		class="mt-1 w-full cursor-pointer rounded-lg border border-[#3C3C3C] bg-[#2A2A2A] py-3 text-sm font-bold text-gray-100 transition-colors hover:border-pink-400/60 hover:text-white"
		onclick={showMore}
	>
		{m.show_more()}
	</button>
{/if}
