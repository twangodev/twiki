<script lang="ts">
	import type { PageLabel } from '$lib/types';
	import LinkLock from './LinkLock.svelte';
	import PageLogo from './PageLogo.svelte';

	const { page, title }: { page: PageLabel; title?: string } = $props();
</script>

<PageLogo logo={page.logo} />{title ?? page.title}{#if page.locked}<LinkLock />{/if}
