<script lang="ts">
	import { site } from '$lib/config';
	import { enhance } from '$app/forms';
	import type { SubmitFunction } from '@sveltejs/kit';
	import { lookupGithubUser } from '$lib/github-user';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import UserPlus from '@lucide/svelte/icons/user-plus';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let adding = $state(false);
	let lookupError = $state('');
	let newMode = $state('specific');
	let editing = $state<string | null>(null);
	let editMode = $state('all');

	function edit(grant: PageProps['data']['grants'][number]) {
		editing = grant.githubId;
		editMode = grant.courses ? 'specific' : 'all';
	}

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
		return async ({ update }) => {
			try {
				await update();
			} finally {
				adding = false;
			}
		};
	};
</script>

<svelte:head><title>Access · {site.title}</title></svelte:head>

{#snippet coursePicker(
	id: string,
	mode: string,
	selected: string[],
	changeMode: (mode: string) => void
)}
	<div class="my-3">
		<label for={id + '-mode'} class="mb-1 block text-sm font-medium">Access</label>
		<select
			id={id + '-mode'}
			name="mode"
			value={mode}
			onchange={(event) => changeMode(event.currentTarget.value)}
			class="rounded-md border border-border bg-bg px-2 py-1.5 text-sm"
		>
			<option value="specific">Specific courses</option>
			<option value="all">All courses</option>
		</select>
		{#if mode === 'specific'}
			<fieldset class="mt-2 max-h-52 overflow-y-auto rounded-md border border-border px-3 pb-2">
				<legend class="px-1 text-sm">Courses</legend>
				{#each data.courses as course (course.slug)}
					<label class="my-1 flex items-start gap-2 text-sm">
						<input
							type="checkbox"
							name="course"
							value={course.slug}
							checked={selected.includes(course.slug)}
							class="mt-1"
						/>
						<span>{course.title} <span class="text-xs text-muted">{course.slug}</span></span>
					</label>
				{:else}
					<p class="text-sm text-muted">No courses available.</p>
				{/each}
			</fieldset>
		{/if}
	</div>
{/snippet}

<section class="mx-auto w-full max-w-xl">
	<header class="mb-6">
		<h1 class="mb-2 text-3xl font-semibold tracking-tight">Access</h1>
		<p class="text-sm text-muted">Choose which courses each approved reader can access.</p>
	</header>

	<form method="POST" action="?/add" use:enhance={addAccess} class="mb-6">
		<label for="github-username" class="mb-2 block text-sm font-medium">GitHub username</label>
		<div class="flex gap-2">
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
				class="min-w-0 flex-1 rounded-lg border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-accent focus:ring-1 focus:ring-accent"
			/>
			<button
				disabled={adding}
				class="flex shrink-0 items-center gap-2 rounded-lg bg-text px-3 py-2 text-sm font-medium text-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
				><UserPlus size={16} />{adding ? 'Adding…' : 'Add access'}</button
			>
		</div>
		{@render coursePicker('new', newMode, [], (mode) => (newMode = mode))}
	</form>

	<noscript><p>Enable JavaScript to look up GitHub accounts and add access.</p></noscript>
	{#if lookupError || form?.error}<p role="alert" class="mb-4 text-sm text-accent">
			{lookupError || form?.error}
		</p>{/if}
	{#if form?.message}<p role="status" class="mb-4 text-sm text-muted">{form.message}</p>{/if}

	<ul
		class="m-0 list-none divide-y divide-border border-y border-border p-0"
		aria-label="People with access"
	>
		<li class="flex items-center justify-between gap-3 py-4">
			<div>
				<p class="font-medium">You</p>
				<p class="text-xs text-muted">GitHub ID {data.ownerId}</p>
			</div>
			<span class="flex items-center gap-1.5 text-xs text-muted"
				><ShieldCheck size={14} />Owner</span
			>
		</li>
		{#each data.grants as grant (grant.githubId)}
			<li class="py-4">
				<div class="flex items-center justify-between gap-3">
					<div class="min-w-0">
						<a
							class="font-medium text-text hover:text-accent"
							href={`https://github.com/${grant.githubLogin}`}
							target="_blank"
							rel="noreferrer">@{grant.githubLogin}</a
						>
						<p class="text-xs text-muted">
							{grant.courses ? grant.courses.join(', ') : 'All courses'}
						</p>
					</div>
					<div class="flex items-center gap-1">
						<button
							type="button"
							class="rounded-md px-2 py-1 text-sm text-muted hover:bg-accent-soft hover:text-accent"
							aria-label={`Edit @${grant.githubLogin}`}
							onclick={() => edit(grant)}>Edit</button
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
						use:enhance={() =>
							async ({ result, update }) => {
								if (result.type === 'success') editing = null;
								await update();
							}}
					>
						<input type="hidden" name="githubId" value={grant.githubId} />
						<input type="hidden" name="githubLogin" value={grant.githubLogin} />
						{@render coursePicker(
							'edit-' + grant.githubId,
							editMode,
							grant.courses ?? [],
							(mode) => (editMode = mode)
						)}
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
	{#if !data.grants.length}<p class="mt-4 text-sm text-muted">Only you have access.</p>{/if}
</section>
