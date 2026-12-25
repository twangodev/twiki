<script lang="ts">
	import { site } from '$lib/config';
	import { courseLabel, groupCourses, groupHeadingIds } from '$lib/course-navigation';
	import type { NavigationView } from '$lib/server/navigation';
	import LinkLock from './LinkLock.svelte';

	const { courses, html }: { courses: NavigationView['courses']; html: string } = $props();
	const groups = $derived(groupCourses(courses, site.navigation));
	const ids = $derived(
		groupHeadingIds(
			html,
			groups.map(([name]) => name)
		)
	);
</script>

{#if groups.length}
	<nav aria-label={site.navigation.all}>
		{#each groups as [name, entries] (name)}
			{#if name}
				<h2 id={ids.get(name)}>{name}</h2>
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
