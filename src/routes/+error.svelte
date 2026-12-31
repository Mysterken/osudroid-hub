<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import Seo from '#lib/components/layouts/Seo.svelte';
	import { page } from '$app/state';
	import ContentLayout from '#lib/components/layouts/ContentLayout.svelte';
	import MessagePage from '#lib/components/layouts/MessagePage.svelte';

	const status = $derived(page.status);
	const title = $derived(status === 404 ? m.error_not_found_title() : m.error_generic_title());
	const message = $derived(
		// SvelteKit's own messages ("Not Found", "Internal Error") are English and say nothing useful
		page.error?.message && !['Not Found', 'Internal Error'].includes(page.error.message)
			? page.error.message
			: status === 404
				? m.error_not_found_message()
				: m.error_generic_message()
	);
</script>

<Seo title="{title} - osu!droid Hub" noindex />

<ContentLayout>
	<MessagePage {title} {message} code={status} />
</ContentLayout>
