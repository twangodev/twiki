<script lang="ts">
	import type { CourseListing } from '$lib/types';

	const { listing }: { listing: CourseListing } = $props();

	function href(slug: string) {
		return '/' + slug.replace(/\/$/, '').split('/').map(encodeURIComponent).join('/');
	}
</script>

{#if listing.term}
	<p class="text-sm text-muted">{listing.term}</p>
{/if}
{#if listing.entries.length}
	<ul class="not-prose m-0 list-none divide-y divide-border p-0" aria-label="Course sections">
		{#each listing.entries as section (section.slug)}
			<li>
				<a
					class="internal block py-2.5 font-medium text-accent hover:underline"
					href={href(section.slug)}>{section.title}</a
				>
			</li>
		{/each}
	</ul>
{/if}
