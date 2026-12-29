<script lang="ts">
	import LinkLock from '$lib/components/doc/LinkLock.svelte';
	import PageLogo from '$lib/components/doc/PageLogo.svelte';
	import Folder from '@lucide/svelte/icons/folder';
	import FileText from '@lucide/svelte/icons/file-text';
	import CourseCatalog from '$lib/components/doc/CourseCatalog.svelte';
	import CourseIndex from '$lib/components/doc/CourseIndex.svelte';
	import NoteProperties from '$lib/components/doc/NoteProperties.svelte';
	import NoteActions from '$lib/components/doc/NoteActions.svelte';
	import { textExportUrl } from '$lib/text-exports';
	import SEO from '$lib/components/SEO.svelte';
	import Backlinks from '$lib/components/doc/Backlinks.svelte';
	import Breadcrumbs from '$lib/components/doc/Breadcrumbs.svelte';
	import ContentMeta from '$lib/components/doc/ContentMeta.svelte';
	import LicenseNotice from '$lib/components/doc/LicenseNotice.svelte';
	import LockedContent from '$lib/components/doc/LockedContent.svelte';
	import { enhanceArticle, tikzTheme } from '$lib/components/doc/enhancements';
	import { linkPopovers } from '$lib/components/popover';
	import type { PageData } from './$types';
	import { canonicalUrl, curator, noteSchema, pageAuthor } from '$lib/metadata';
	import { socialImageUrl } from '$lib/social-image';

	interface Props {
		data: PageData;
	}

	const { data }: Props = $props();

	const articleKey = $derived(data.kind === 'page' ? JSON.stringify(data.page) : '');

	const canonical = $derived(data.route === '' ? '/' : `/${data.route}`);
	const author = $derived(data.kind === 'page' ? pageAuthor(data.page) : undefined);
	// Split only a leading H1, retaining its original markup and deep-link id.
	const heading = $derived(
		data.kind === 'page' ? (data.page.html.match(/^\s*<h1\b[^>]*>[\s\S]*?<\/h1>/i)?.[0] ?? '') : ''
	);
	const body = $derived(data.kind === 'page' ? data.page.html.slice(heading.length) : '');

	// Pagefind permits only the final comma-separated filter to use inline
	// `key:value` syntax. Emit one hidden capture element per value instead so
	// course and every tag become independent, repeatable filters.
	const pagefindCourse = $derived.by(() => {
		if (data.route === '') return undefined;
		return data.route.split('/')[0];
	});

	function shortDate(iso?: string): string {
		return iso
			? new Date(iso).toLocaleDateString('en-US', {
					year: 'numeric',
					month: 'short',
					day: 'numeric'
				})
			: '';
	}
</script>

<svelte:head>
	<link rel="alternate" type="text/plain" title="LLM index" href="/llms.txt" />
	{#if data.kind === 'page' && !data.page.locked}
		<link rel="alternate" type="text/markdown" href={textExportUrl(data.page.slug)} />
		<link rel="alternate" type="text/plain" href={textExportUrl(data.page.slug, 'txt')} />
	{/if}
</svelte:head>

{#snippet pageHeading(title: string)}
	{#if heading}
		{@html heading}
	{:else}
		<h1>{title}</h1>
	{/if}
{/snippet}

{#if data.kind === 'page'}
	<SEO
		title={data.route === '' ? undefined : data.page.title}
		description={data.page.description}
		{canonical}
		type="article"
		noindex={!data.page.publication.public}
		jsonLd={noteSchema(canonical, data.page)}
		image={socialImageUrl(data.page.slug)}
		modified={data.page.dates.modified}
		published={data.page.dates.published}
		{author}
		tags={data.page.tags}
	/>

	<Breadcrumbs route={data.route} current={data.page.title} />

	{#key articleKey}
		<article
			class="prose max-w-none dark:prose-invert"
			data-pagefind-body={data.page.locked ? undefined : true}
			data-pagefind-ignore={data.page.locked ? true : undefined}
			{@attach enhanceArticle(articleKey)}
			{@attach tikzTheme}
			{@attach linkPopovers(articleKey)}
		>
			{#if data.route !== ''}
				<div class="hidden" data-pagefind-ignore>
					<span data-pagefind-filter="course">{pagefindCourse}</span>
					{#each data.page.tags as tag (tag)}
						<span data-pagefind-filter="tag">{tag}</span>
					{/each}
				</div>
				<!-- Frontmatter title beats Pagefind's h1-scraping (some pages lack an h1). -->
				<span class="sr-only" data-pagefind-meta="title">{data.page.title}</span>
			{/if}
			{#if data.page.logo && !data.page.locked}
				<div class="flex items-start gap-3">
					<PageLogo
						logo={data.page.logo}
						size={40}
						class="page-logo size-8 text-accent sm:size-10"
					/>
					{@render pageHeading(data.page.title)}
				</div>
			{:else}
				{@render pageHeading(data.page.title)}
			{/if}
			{#if !data.isIndex}
				<div class="doc-meta" data-pagefind-ignore>
					{#if !data.page.locked && data.page.recap}
						<p class="pb-2 text-sm text-text/75">{data.page.recap}</p>
					{/if}
					<ContentMeta
						modified={data.route ? data.page.dates?.modified : undefined}
						published={data.route ? data.page.dates?.published : undefined}
						author={data.page.locked ? undefined : (author ?? curator)}
						curated={!author}
						readingTime={data.route ? data.page.readingTime : undefined}
						publication={data.page.publication}
					/>
				</div>
			{/if}
			{#if data.page.locked}
				<LockedContent />
				{#if data.page.toc.length}
					<div class="mt-6 space-y-3" aria-label="Page outline">
						{#each data.page.toc as heading (heading.slug)}
							<div
								id={heading.slug}
								class="scroll-mt-20 border-l border-border pl-3 text-sm text-muted"
								style:margin-left={`${heading.depth * 0.75}rem`}
							>
								{heading.text}
							</div>
						{/each}
					</div>
				{/if}
			{:else}
				{#if data.page.listing}
					<CourseIndex listing={data.page.listing} html={data.page.html} />
				{:else if !data.page.catalog}
					{#key data.page.slug}
						<NoteActions
							slug={data.page.slug}
							clipboardMarkdown={data.clipboardMarkdown}
							publicNoteUrl={data.page.publication.public ? canonicalUrl(canonical) : undefined}
							properties={data.page.properties}
						/>
					{/key}
				{/if}
				{@html body}
				{#if data.page.catalog}
					<CourseCatalog courses={data.navigation.courses} html={data.page.html} />
				{/if}
				{#if data.page.sources}
					<section
						aria-label="Sources"
						class="not-prose mt-8 border-t border-border pt-3 text-sm text-text/75 [&_dt]:text-inherit"
						data-pagefind-ignore
					>
						<NoteProperties properties={[data.page.sources]} />
					</section>
				{/if}
			{/if}
		</article>
	{/key}
	{#if data.page.license}
		<div class="mt-6"><LicenseNotice license={data.page.license} /></div>
	{/if}

	{#if !data.isIndex}
		<Backlinks backlinks={data.page.backlinks} />
	{/if}
{:else}
	<SEO
		title={data.listing.name}
		description={`Browse ${data.listing.name} course notes and files. Public material is readable; other content requires access.`}
		{canonical}
	/>

	<Breadcrumbs route={data.route} current={data.listing.name} />

	<article class="prose max-w-none dark:prose-invert" data-pagefind-body>
		{#if pagefindCourse}
			<span class="hidden" data-pagefind-ignore data-pagefind-filter="course">
				{pagefindCourse}
			</span>
		{/if}
		<h1>{data.listing.name}</h1>
		<p class="text-muted">
			{data.listing.pageCount}
			{data.listing.pageCount === 1 ? 'item' : 'items'} under this folder.
		</p>
	</article>

	<ul class="m-0 mt-4 list-none p-0">
		{#each data.listing.entries as entry (entry.route)}
			<li>
				<a
					class="flex items-center gap-3 rounded-md px-3 py-2 text-sm text-text no-underline hover:bg-surface"
					href={entry.route}
				>
					{#if entry.logo}
						<PageLogo logo={entry.logo} class="text-muted" />
					{:else if entry.isFolder}
						<Folder class="size-4 shrink-0 text-muted" aria-hidden="true" />
					{:else}
						<FileText class="size-4 shrink-0 text-muted" aria-hidden="true" />
					{/if}
					<span class="min-w-0 flex-1 truncate font-medium">{entry.title}</span>
					{#if entry.locked}<LinkLock />{/if}
					{#if entry.modified}
						<span class="shrink-0 text-xs text-muted">{shortDate(entry.modified)}</span>
					{/if}
				</a>
			</li>
		{/each}
	</ul>
{/if}
