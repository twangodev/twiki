<script lang="ts">
	import { untrack } from 'svelte';
	import Search from '@lucide/svelte/icons/search';
	import X from '@lucide/svelte/icons/x';
	import { site } from '$lib/config';
	import { courseOffering } from '$lib/course-navigation';

	let {
		courses,
		initial = [],
		disabled = false
	}: {
		courses: { slug: string; title: string }[];
		initial?: string[] | null;
		disabled?: boolean;
	} = $props();

	const id = $props.id();
	let mode = $state(untrack(() => (initial === null ? 'all' : 'specific')));
	let selected = $state(untrack(() => new Set(initial ?? [])));
	let query = $state('');
	let searchInput: HTMLInputElement | undefined = $state();

	const offerings = $derived(
		courses
			.map((course) => courseOffering(course, site.navigation))
			.sort(
				(a, b) =>
					(a.group.order === b.group.order ? 0 : a.group.order - b.group.order) ||
					a.label.localeCompare(b.label, undefined, { numeric: true })
			)
	);
	const choices = $derived(offerings.filter((course) => selected.has(course.slug)));
	const groups = $derived.by(() => {
		const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
		const grouped = new Map<string, typeof offerings>();
		for (const course of offerings) {
			const text =
				`${course.label} ${course.title} ${course.group.label} ${course.slug}`.toLowerCase();
			if (!words.every((word) => text.includes(word))) continue;
			let group = grouped.get(course.group.label);
			if (!group) grouped.set(course.group.label, (group = []));
			group.push(course);
		}
		return [...grouped];
	});

	function toggle(slug: string) {
		const next = new Set(selected);
		if (next.has(slug)) next.delete(slug);
		else next.add(slug);
		selected = next;
	}

	function remove(slug: string) {
		toggle(slug);
		searchInput?.focus();
	}

	function choiceLabel(course: (typeof offerings)[number]) {
		return course.group.label ? `${course.label} · ${course.group.label}` : course.label;
	}
</script>

<fieldset {disabled} class="min-w-0">
	<legend class="sr-only">Access</legend>
	<div class="flex flex-wrap items-center gap-x-5 gap-y-1">
		{#each [{ value: 'specific', label: 'Specific courses' }, { value: 'all', label: 'All courses' }] as option (option.value)}
			<label class="flex min-h-8 cursor-pointer items-center gap-2 text-sm">
				<input
					type="radio"
					name="mode"
					value={option.value}
					bind:group={mode}
					class="size-4 shrink-0 accent-accent"
				/>
				{option.label}
			</label>
		{/each}
	</div>
	{#if mode === 'specific'}
		<div class="mt-3 overflow-hidden rounded-lg border border-border">
			<div class="flex items-center gap-2 border-b border-border px-3 focus-within:border-accent">
				<Search size={16} class="shrink-0 text-muted" aria-hidden="true" />
				<label for={id + '-course-search'} class="sr-only">Search courses</label>
				<input
					id={id + '-course-search'}
					bind:this={searchInput}
					bind:value={query}
					type="search"
					onkeydown={(event) => {
						if (event.key === 'Enter') event.preventDefault();
					}}
					placeholder="Search by course or semester"
					autocomplete="off"
					class="min-h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-text/65 sm:text-sm"
				/>
				<span aria-live="polite" class="sr-only">{choices.length} selected</span>
			</div>
			{#if groups.length}
				<div role="region" aria-label="Course offerings" class="max-h-56 overflow-y-auto">
					{#each groups as [group, groupCourses] (group)}
						<div role="group" aria-label={group || 'Courses'}>
							{#if group}
								<p class="sticky top-0 m-0 bg-bg px-3 pt-2 pb-1 text-xs font-medium text-text/75">
									{group}
								</p>
							{/if}
							{#each groupCourses as course (course.slug)}
								<label
									class="flex min-h-11 cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm focus-within:bg-surface hover:bg-surface"
								>
									<span class="min-w-0">
										<span class="font-medium">{course.label}</span>
										{#if course.title}
											<span class="text-xs text-text/75"> · {course.title}</span>
										{/if}
									</span>
									<input
										type="checkbox"
										aria-label={choiceLabel(course)}
										checked={selected.has(course.slug)}
										onchange={() => toggle(course.slug)}
										class="size-4 shrink-0 accent-accent"
									/>
								</label>
							{/each}
						</div>
					{/each}
				</div>
			{:else}
				<p class="px-3 py-4 text-sm text-muted" role="status">
					{courses.length ? 'No courses match your search.' : 'No courses available.'}
				</p>
			{/if}
		</div>
		{#if choices.length}
			<ul aria-label="Selected courses" class="m-0 mt-2 flex list-none flex-wrap gap-1.5 p-0">
				{#each choices as course (course.slug)}
					<li class="max-w-full">
						<input type="hidden" name="course" value={course.slug} />
						<button
							type="button"
							aria-label={`Remove ${choiceLabel(course)}`}
							onclick={() => remove(course.slug)}
							class="flex min-h-8 max-w-full items-center gap-1.5 rounded-md bg-surface px-2 py-1 text-left text-xs font-medium text-text hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
						>
							<span>{choiceLabel(course)}</span>
							<X size={13} class="shrink-0" aria-hidden="true" />
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	{:else}
		<p class="mt-2 text-sm text-muted">Includes future course offerings.</p>
	{/if}
</fieldset>
