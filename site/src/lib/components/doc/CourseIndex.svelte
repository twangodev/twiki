<script lang="ts">
	import LinkLock from './LinkLock.svelte';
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
						<td class="whitespace-nowrap text-text/75 tabular-nums">{lecture.number}</td>
						<td
							><a class="internal" href={href(lecture.slug)}
								>{lecture.title}{#if lecture.locked}<LinkLock />{/if}</a
							></td
						>
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}
{:else}
	{#if listing.term}
		<p class="text-sm text-text/75">{listing.term}</p>
	{/if}
	{#if listing.entries.length}
		<ul class="not-prose m-0 list-none divide-y divide-border p-0" aria-label="Course sections">
			{#each listing.entries as section (section.slug)}
				<li>
					<a class="internal block py-2.5 font-medium hover:underline" href={href(section.slug)}
						>{section.title}{#if section.locked}<LinkLock />{/if}</a
					>
				</li>
			{/each}
		</ul>
	{/if}
{/if}

<style>
	a {
		color: color-mix(in srgb, var(--color-accent) 80%, var(--color-text));
	}
</style>
