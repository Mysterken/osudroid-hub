<script lang="ts">
	import { Toast } from '@skeletonlabs/skeleton-svelte';
	import { toaster } from '#lib/utils/toaster.ts';
	let { children } = $props();
	import '../app.css';
</script>

<!-- At least as tall as the window, so that the footer of a short page sits at its bottom -->
<div class="flex min-h-dvh flex-col">
	{@render children()}
</div>

<Toast.Group {toaster}>
	{#snippet children(toast)}
		<Toast {toast}>
			<Toast.Message>
				<Toast.Title>{toast.title}</Toast.Title>
				<Toast.Description>{toast.description}</Toast.Description>
			</Toast.Message>
			<Toast.CloseTrigger />
		</Toast>
	{/snippet}
</Toast.Group>
