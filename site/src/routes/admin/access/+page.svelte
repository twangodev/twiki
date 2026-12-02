<script lang="ts">
	import { site } from '$lib/config';
	import { enhance } from '$app/forms';
	import type { SubmitFunction } from '@sveltejs/kit';
	import { lookupGithubUser } from '$lib/github-user';
	import { courseOffering } from '$lib/course-navigation';
	import CoursePicker from './CoursePicker.svelte';
	import UserPlus from '@lucide/svelte/icons/user-plus';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let adding = $state(false);
	let lookupError = $state('');
	let addForm = $state(0);
	let editing = $state<string | null>(null);
	const courseNames = $derived(
		new Map(
			data.courses.map((course) => {
				const { label, group } = courseOffering(course, site.navigation);
				return [course.slug, group.label ? `${label} · ${group.label}` : label];
			})
		)
	);

	const addAccess: SubmitFunction = async ({ formData, cancel }) => {
		if (adding) return cancel();
		adding = true;
		lookupError = '';
		form = null;
		const result = await lookupGithubUser(formData.get('username'));
		if ('error' in result) {
			lookupError = result.error;
			adding = false;
			return cancel();
		}
		formData.set('githubId', result.user.id);
		formData.set('githubLogin', result.user.login);
		return async ({ result, update }) => {
			try {
				await update();
				if (result.type === 'success') addForm += 1;
			} finally {
				adding = false;
			}
		};
	};
</script>

<svelte:head><title>Access · {site.title}</title></svelte:head>

<section class="mx-auto w-full max-w-xl">
	<h1 class="mb-6 text-3xl font-semibold tracking-tight">Access</h1>

	<form method="POST" action="?/add" use:enhance={addAccess} class="mb-6 space-y-4">
		<div>
			<label for="github-username" class="mb-2 block text-sm font-medium">GitHub username</label>
			<input
				id="github-username"
				name="username"
				disabled={adding}
				required
				maxlength="40"
				autocomplete="off"
				autocapitalize="none"
				spellcheck="false"
				placeholder="username"
				class="block w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-accent focus:ring-1 focus:ring-accent"
			/>
		</div>
		{#key addForm}
			<CoursePicker courses={data.courses} disabled={adding} />
		{/key}
		<button
			disabled={adding}
			class="flex min-h-10 items-center gap-2 rounded-lg bg-text px-3 py-2 text-sm font-medium text-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
			><UserPlus size={16} />{adding ? 'Adding…' : 'Add access'}</button
		>
	</form>

	<noscript><p>Enable JavaScript to look up GitHub accounts and add access.</p></noscript>
	{#if lookupError || form?.error}<p role="alert" class="mb-4 text-sm text-accent">
			{lookupError || form?.error}
		</p>{/if}
	{#if form?.message}<p role="status" class="mb-4 text-sm text-muted">{form.message}</p>{/if}

	<h2 id="people-heading" class="mb-2 text-sm font-medium">People with access</h2>
	<ul
		class="m-0 list-none divide-y divide-border border-y border-border p-0"
		aria-labelledby="people-heading"
	>
		<li class="py-4">
			<p class="font-medium">
				You <span class="ml-1 text-xs font-normal text-text/75">Owner</span>
			</p>
			<p class="mt-1 text-sm text-text/75">All courses</p>
		</li>
		{#each data.grants as grant (grant.githubId)}
			<li class="py-4">
				<div class="flex items-start justify-between gap-3">
					<div class="min-w-0 flex-1">
						<a
							class="font-medium wrap-anywhere text-text hover:text-accent"
							href={`https://github.com/${grant.githubLogin}`}
							target="_blank"
							rel="noreferrer">@{grant.githubLogin}</a
						>
						{#if grant.courses}
							<ul
								aria-label="Granted courses"
								class="m-0 mt-1.5 flex list-none flex-wrap gap-1.5 p-0"
							>
								{#each grant.courses as slug (slug)}
									<li
										class="max-w-full rounded-md bg-surface px-2 py-1 text-xs wrap-anywhere text-text/90"
									>
										{courseNames.get(slug) ?? `${slug} (unavailable)`}
									</li>
								{/each}
							</ul>
						{:else}
							<p class="mt-1 text-sm text-text/75">All courses</p>
						{/if}
					</div>
					<div class="flex shrink-0 items-center gap-1">
						<button
							type="button"
							class="rounded-md px-2 py-1 text-sm text-muted hover:bg-accent-soft hover:text-accent"
							aria-label={`Edit @${grant.githubLogin}`}
							onclick={() => (editing = grant.githubId)}>Edit</button
						>
						<form
							method="POST"
							action="?/revoke"
							use:enhance={({ cancel }) => {
								if (!confirm(`Revoke @${grant.githubLogin}'s access and sign out their sessions?`))
									cancel();
							}}
						>
							<input type="hidden" name="githubId" value={grant.githubId} />
							<button
								class="rounded-md px-2 py-1 text-sm text-muted hover:bg-accent-soft hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
								aria-label={`Revoke @${grant.githubLogin}`}>Revoke</button
							>
						</form>
					</div>
				</div>
				{#if editing === grant.githubId}
					<form
						method="POST"
						action="?/add"
						class="mt-4 space-y-3"
						use:enhance={() =>
							async ({ result, update }) => {
								if (result.type === 'success') editing = null;
								await update();
							}}
					>
						<input type="hidden" name="githubId" value={grant.githubId} />
						<input type="hidden" name="githubLogin" value={grant.githubLogin} />
						<CoursePicker courses={data.courses} initial={grant.courses} />

						<button type="submit" class="rounded-md bg-text px-3 py-1.5 text-sm text-bg"
							>Save access</button
						>
						<button
							type="button"
							class="px-3 py-1.5 text-sm text-muted"
							onclick={() => (editing = null)}>Cancel</button
						>
					</form>
				{/if}
			</li>
		{/each}
	</ul>
</section>
