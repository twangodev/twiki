<script lang="ts">
	import { page } from '$app/state';
	import { afterNavigate } from '$app/navigation';
	import { tick, onDestroy } from 'svelte';
	import { fade } from 'svelte/transition';
	import { prefersReducedMotion } from 'svelte/motion';
	import BookOpen from '@lucide/svelte/icons/book-open';
	import FolderCode from '@lucide/svelte/icons/folder-code';
	import ChevronsUpDown from '@lucide/svelte/icons/chevrons-up-down';
	import LogOut from '@lucide/svelte/icons/log-out';
	import LogIn from '@lucide/svelte/icons/log-in';
	import { siGithub } from 'simple-icons';
	const publicEdition = $derived(page.data.edition === 'public');
	import type { NavNode } from '$lib/types';
	import { courseGroup, courseLabel, groupCourses } from '$lib/course-navigation';
	import type { NavigationView } from '$lib/server/navigation';
	import { isNotebookRoute } from '$lib/notebook-nav';
	import { authEnabled, site } from '$lib/config';
	import { ThemeToggle } from '$lib/components/ui';
	import IconButton from '$lib/components/ui/IconButton.svelte';
	import NavTree from './NavTree.svelte';
	import ReaderModeToggle from './ReaderModeToggle.svelte';
	import AccessLink from './AccessLink.svelte';
	import ConnectToAI from './ConnectToAI.svelte';
	import FileExplorer from '$lib/components/files/FileExplorer.svelte';
	import { fileWorkspace } from '$lib/components/files/file-workspace.svelte';
	import { SearchButton } from '$lib/components/search';

	const { navigation }: { navigation: NavigationView } = $props();
	const workspace = fileWorkspace();
	const uid = $props.id();
	const path = $derived(decodeURI(page.url.pathname));
	const course = $derived(navigation.course);
	const courseNodes = $derived(
		(course?.children.length
			? course.children
			: course
				? [{ ...course, segment: 'index', children: [] }]
				: []
		)
			.map((node) => ({
				...node,
				title: ['README', 'index'].includes(node.segment)
					? 'Overview'
					: ((
							{
								lectures: 'Lectures',
								homework: 'Homework',
								exams: 'Exams',
								projects: 'Projects'
							} as Record<string, string>
						)[node.title] ?? node.title)
			}))
			.sort(
				(a, b) =>
					Number(['README', 'index'].includes(b.segment)) -
					Number(['README', 'index'].includes(a.segment))
			)
	);
	let choosing = $state(false);
	let explorer = $derived<'notes' | 'files'>(
		page.data.kind === 'file-browser' && !isNotebookRoute(course ? [course] : [], path)
			? 'files'
			: 'notes'
	);
	let query = $state('');
	let search: HTMLInputElement | undefined;
	let switcher: HTMLButtonElement | undefined;
	let viewport: HTMLElement | undefined;
	let expanded = $state<Record<string, boolean>>({});
	function caption(node: NavNode) {
		return courseGroup(node, site.navigation).label || site.navigation.workspace;
	}
	function label(node: Pick<NavNode, 'segment' | 'title'>) {
		return courseLabel(node, site.navigation);
	}
	const groups = $derived(groupCourses(navigation.courses, site.navigation, query));
	async function toggleCourses() {
		choosing = !choosing;
		query = '';
		if (choosing) {
			await tick();
			search?.focus();
		}
	}
	let scrollTimer: ReturnType<typeof setTimeout> | undefined;
	function revealActiveLink() {
		clearTimeout(scrollTimer);
		if (!viewport || explorer !== 'notes') return;
		scrollTimer = setTimeout(() => {
			const link = viewport?.querySelector<HTMLElement>('[aria-current="page"]');
			if (!link || !viewport || !link.getClientRects().length) return;
			const bounds = viewport.getBoundingClientRect(),
				row = link.getBoundingClientRect();
			if (row.top < bounds.top || row.bottom > bounds.bottom)
				viewport.scrollTo({
					top:
						viewport.scrollTop + row.top - bounds.top - viewport.clientHeight / 2 + row.height / 2,
					behavior: prefersReducedMotion.current ? 'instant' : 'smooth'
				});
		}, 200);
	}
	afterNavigate(() => {
		choosing = false;
		query = '';
		const next = { ...expanded };
		function reveal(nodes: NavNode[]): boolean {
			let found = false;
			for (const node of nodes) {
				const childActive = reveal(node.children);
				if (childActive && node.route) next[node.route] = true;
				if (childActive || node.route === path) found = true;
			}
			return found;
		}
		reveal(courseNodes);
		expanded = next;
		revealActiveLink();
	});
	onDestroy(() => clearTimeout(scrollTimer));
</script>

<div class="doc-sidebar-content flex h-full min-h-0 flex-col gap-3">
	<a class="text-[1.05rem] font-bold tracking-[-0.01em] text-text no-underline" href="/">
		{site.name}
	</a>
	<SearchButton />
	<button
		class="course-switcher"
		{@attach (element) => {
			switcher = element as HTMLButtonElement;
		}}
		aria-expanded={choosing || !course}
		aria-controls={`${uid}-courses`}
		onclick={toggleCourses}
	>
		<span>
			<small>{course ? caption(course) : site.navigation.workspace}</small><strong>
				{course ? label(course) : site.navigation.browse}
			</strong>
		</span>
		<ChevronsUpDown size={15} />
	</button>
	{#if course && !choosing}
		<div
			class="inline-flex shrink-0 gap-0.5 self-start rounded-full bg-surface p-0.5"
			role="group"
			aria-label="Explorer view"
		>
			{#each ['notes', 'files'] as view (view)}
				<button
					class="flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.6875rem] leading-4 text-muted aria-pressed:bg-bg aria-pressed:text-text"
					aria-pressed={explorer === view}
					aria-controls={`${uid}-courses`}
					onclick={() => {
						explorer = view as 'notes' | 'files';
						revealActiveLink();
					}}
				>
					{#if view === 'notes'}<BookOpen size={12} />Notes{:else}<FolderCode size={12} />Files{/if}
				</button>
			{/each}
		</div>
	{/if}
	<nav
		id={`${uid}-courses`}
		class="course-navigation min-h-0 flex-1 overflow-y-auto"
		aria-label="Documentation"
		{@attach (element) => {
			viewport = element;
		}}
	>
		{#if choosing || !course}
			<div>
				<input
					{@attach (element) => {
						search = element as HTMLInputElement;
					}}
					bind:value={query}
					aria-label={site.navigation.find}
					placeholder={`${site.navigation.find}…`}
					onkeydown={(event) => {
						if (event.key === 'Escape') {
							choosing = false;
							query = '';
							switcher?.focus();
						}
					}}
				/>
				{#each groups as [name, courses] (name)}
					{#if name}<p class="group-label">{name}</p>{/if}
					{#each courses as item (item.segment)}
						<a
							class="course-option"
							href={item.route}
							onclick={() => (choosing = false)}
							aria-current={item.segment === course?.segment ? 'true' : undefined}
						>
							{label(item)}
						</a>
					{/each}
				{/each}
				{#if !groups.length}<p class="empty">No matches for “{query}”.</p>{/if}
				<div class="workspace-links">
					<a class="course-option" href="/">{site.navigation.home}</a>
					{#each navigation.workspaceLinks as node (node.segment)}<a
							class="course-option"
							href={node.route}
						>
							{node.title}
						</a>{/each}
				</div>
			</div>
		{:else}
			{#key course.segment}
				{#if explorer === 'notes'}
					<div in:fade={{ duration: prefersReducedMotion.current ? 0 : 120 }}>
						<NavTree nodes={courseNodes} bind:expanded />
					</div>
				{:else}
					<FileExplorer course={course.segment} />
				{/if}
			{/key}
		{/if}
	</nav>
	{#if authEnabled && page.data.mcpUrl}
		<ConnectToAI serverUrl={page.data.mcpUrl} />
	{/if}
	<div class="flex shrink-0 items-center justify-between border-t border-border pt-3">
		{#if site.repository}
			<a
				href={site.repository}
				target="_blank"
				rel="noopener noreferrer"
				aria-label="Source on GitHub"
				title="Source on GitHub"
				class="inline-flex size-9 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-text"
			>
				<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
					<path d={siGithub.path} />
				</svg>
			</a>
		{/if}
		<ThemeToggle /><ReaderModeToggle />
		{#if authEnabled}
			<AccessLink />
			{#if publicEdition}
				<a
					href={`/login?next=${encodeURIComponent(page.url.pathname)}`}
					data-sveltekit-reload
					aria-label="Sign in"
					title="Sign in"
					class="inline-flex size-9 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-text"
				>
					<LogIn size={16} />
				</a>
			{:else}
				<form method="post" action="/logout" onsubmit={() => workspace.clear()}>
					<IconButton type="submit" aria-label="Sign out" title="Sign out">
						<LogOut size={16} />
					</IconButton>
				</form>
			{/if}
		{/if}
	</div>
</div>

<style>
	.course-switcher {
		display: flex;
		justify-content: space-between;
		align-items: center;
		text-align: left;
		padding: 0.5rem;
		border: 1px solid var(--color-border);
		border-radius: 0.375rem;
		cursor: pointer;
		color: var(--color-text);
	}
	.course-switcher small,
	.course-switcher strong {
		display: block;
	}
	.course-switcher small {
		font-size: 0.625rem;
		color: var(--color-muted);
		margin-bottom: 0.125rem;
	}
	.course-switcher strong {
		font-size: 0.8125rem;
		font-weight: 600;
	}
	.course-navigation {
		scrollbar-width: thin;
		overflow-anchor: none;
		overscroll-behavior: contain;
	}
	input {
		width: 100%;
		padding: 0.5rem;
		font-size: 0.8125rem;
		border: 1px solid var(--color-border);
		border-radius: 0.25rem;
		background: var(--color-bg);
	}
	.group-label {
		margin: 1rem 0 0.25rem;
		padding-inline: 0.5rem;
		font-size: 0.625rem;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--color-muted);
	}
	.course-option {
		display: block;
		padding: 0.375rem 0.5rem;
		color: var(--color-text);
		font-size: 0.8125rem;
		text-decoration: none;
		border-radius: 0.25rem;
	}
	.course-option:hover,
	.course-switcher:hover {
		background: var(--color-surface);
	}
	.course-option[aria-current] {
		color: var(--color-accent);
	}
	.workspace-links {
		border-top: 1px solid var(--color-border);
		margin-top: 1rem;
		padding-top: 0.5rem;
	}
	.empty {
		font-size: 0.8125rem;
		color: var(--color-muted);
		padding: 0.5rem;
	}
	button:focus-visible,
	a:focus-visible,
	input:focus-visible {
		outline: 2px solid var(--color-accent);
		outline-offset: -1px;
	}
</style>
