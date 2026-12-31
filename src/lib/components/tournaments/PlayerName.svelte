<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { localHref } from '#lib/utils/localHref.ts';

	let {
		uid,
		username,
		alias,
		whole = false,
		class: className = ''
	}: {
		uid?: number;
		username: string;
		/** The other name a search found this player by. */
		alias?: string;
		/** In a table, whose columns make room for the longest word. */
		whole?: boolean;
		class?: string;
	} = $props();

	// A name too long for its place breaks after an underscore rather than anywhere
	const parts = $derived(username.split(/(?<=_)(?=[^_])/));
</script>

{#snippet name()}
	{#each parts as part, i (i)}{#if i}<wbr />{/if}{part}{/each}
{/snippet}

<span class="min-w-0 {whole ? 'wrap-break-word' : 'wrap-anywhere'}">
	{#if uid}
		<a href={localHref(`/users/${uid}`)} class="hover:text-pink-300 hover:underline {className}">
			{@render name()}
		</a>
	{:else}
		<span class={className}>{@render name()}</span>
	{/if}
	{#if alias}
		<span class="text-xs font-normal text-gray-400">{m.also_known_as({ name: alias })}</span>
	{/if}
</span>
