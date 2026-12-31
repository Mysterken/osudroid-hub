<script>
	import { m } from '#lib/paraglide/messages.js';
	import Seo from '#lib/components/layouts/Seo.svelte';
	import UserNotFound from '#lib/components/users/not-found/UserNotFound.svelte';
	import ContentLayout from '#lib/components/layouts/ContentLayout.svelte';
</script>

<Seo title="{m.user_not_found()} - osu!droid Hub" noindex />

<ContentLayout>
	<UserNotFound />
</ContentLayout>
