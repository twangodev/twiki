<script lang="ts">
	import type { CourseListing } from '$lib/types';

	const { listing }: { listing: CourseListing } = $props();

	function href(slug: string) {
		return '/' + slug.replace(/\/$/, '').split('/').map(encodeURIComponent).join('/');
	}
</script>

{#if listing.kind === 'lectures'}
	{#if listing.entries.length}
		<table aria-label="Lectures">
			<thead>
				<tr>
					<th class="min-w-20 whitespace-nowrap" scope="col">Lecture</th>
					<th class="w-full" scope="col">Title</th>
				</tr>
			</thead>
			<tbody>
				{#each listing.entries as lecture (lecture.slug)}
					<tr>
						<td class="whitespace-nowrap text-muted tabular-nums">{lecture.number}</td>
						<td><a class="internal" href={href(lecture.slug)}>{lecture.title}</a></td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}
{:else}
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
{/if}
