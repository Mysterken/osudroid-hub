<script>
	import { m } from '#lib/paraglide/messages.js';
	import Seo from '#lib/components/layouts/Seo.svelte';
	import UserNotFound from '#lib/components/users/not-found/UserNotFound.svelte';
	import ContentLayout from '#lib/components/layouts/ContentLayout.svelte';
	import SearchBar from '#lib/components/ui/SearchBar.svelte';
	import Footer from '#lib/components/layouts/Footer.svelte';
</script>

<Seo title="{m.user_not_found()} - osu!droid Hub" noindex />

<SearchBar />

<ContentLayout>
	<UserNotFound />
</ContentLayout>

<Footer />
