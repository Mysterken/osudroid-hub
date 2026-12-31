<!-- The shape of the player card, the tabs and the first plays -->
<div
	class="flex flex-col gap-4 px-3 py-3 tablet-sm:p-0 desktop-sm:grid desktop-sm:grid-cols-[360px_minmax(0,1fr)] desktop-sm:items-start desktop-sm:gap-6"
	aria-hidden="true"
>
	<div class="placeholder h-96 w-full animate-pulse rounded-xl desktop-sm:h-150"></div>
	<div class="flex flex-col gap-4">
		<div class="placeholder h-11 w-full animate-pulse rounded-lg"></div>
		{#each [1, 2, 3, 4, 5] as row (row)}
			<div class="placeholder h-28 w-full animate-pulse rounded-lg"></div>
		{/each}
	</div>
</div>
