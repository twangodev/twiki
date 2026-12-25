<script lang="ts">
	import { site } from '$lib/config';
	import { courseLabel, groupCourses, headingGroups } from '$lib/course-navigation';
	import type { NavigationView } from '$lib/server/navigation';
	import LinkLock from './LinkLock.svelte';

	const { courses, html }: { courses: NavigationView['courses']; html: string } = $props();
	const groups = $derived(headingGroups(html, groupCourses(courses, site.navigation)));
</script>

{#if groups.length}
	<nav aria-label={site.navigation.all}>
		{#each groups as { label, id, entries } (label)}
			{#if label}
				<h2 {id}>{label}</h2>
			{/if}
			<ul>
				{#each entries as course (course.segment)}
					<li>
						<a class="internal" href={course.route}>
							{courseLabel(course, site.navigation)}{#if course.locked}<LinkLock />{/if}
						</a>
					</li>
				{/each}
			</ul>
		{/each}
	</nav>
{/if}
