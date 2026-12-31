<script lang="ts">
	import MessagePage from '#lib/components/layouts/MessagePage.svelte';
	import { m } from '#lib/paraglide/messages.js';
</script>

<!-- The top bar has the search field and the way home, so there is nothing else here -->
<MessagePage title={m.user_not_found()} message={m.user_not_found_hint()} />
