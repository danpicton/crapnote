<script lang="ts">
	import { ChevronRight, Users } from 'lucide-svelte';
	import { onMount } from 'svelte';
	import { auth } from '$lib/stores/auth.svelte';
	import { theme } from '$lib/stores/theme.svelte';
	import ApiTokens from '$lib/components/ApiTokens.svelte';
	import PasswordInput from '$lib/components/PasswordInput.svelte';
	import ShortcutEditor from '$lib/components/ShortcutEditor.svelte';
	import PageFrame from '$lib/components/PageFrame.svelte';
	import Section from '$lib/components/Section.svelte';
	import { api, ApiError, type VersionStatus } from '$lib/api';

	const isAdmin = $derived(!auth.loading && !!auth.user?.is_admin);

	const sections = $derived([
		{ id: 'appearance', title: 'Appearance' },
		{ id: 'password', title: 'Change password' },
		{ id: 'shortcuts', title: 'Keyboard shortcuts' },
		{ id: 'export', title: 'Export' },
		{ id: 'import', title: 'Import' },
		{ id: 'developer', title: 'Developer' },
		...(isAdmin ? [{ id: 'administration', title: 'Administration' }] : []),
	]);

	// The contents list marks the section being read: the last one whose top
	// has scrolled up to the top of the page, or the last of all at the end.
	let scroller = $state<HTMLElement>();
	let reading = $state('appearance');

	// A section near the end cannot reach the top, so one picked from the list
	// stays marked until the reader scrolls on themselves.
	let picked = false;

	function pick(id: string) {
		picked = true;
		reading = id;
	}

	function followScroll() {
		if (!scroller || picked) return;
		const top = scroller.getBoundingClientRect().top + 80;
		const atEnd = scroller.scrollTop > 0 &&
			scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4;
		const passed = sections.filter(({ id }) =>
			atEnd || (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= top);
		reading = passed.at(-1)?.id ?? 'appearance';
	}

	let exportPassword = $state('');
	let exportError = $state('');
	let exportSubmitting = $state(false);

	let importArchive = $state<File | null>(null);
	let importPassword = $state('');
	let importError = $state('');
	let importSuccess = $state('');
	let importSubmitting = $state(false);

	let newPassword = $state('');
	let newPasswordConfirm = $state('');
	let pwError = $state('');
	let pwSuccess = $state('');
	let pwSubmitting = $state(false);

	let globalThemeError = $state('');
	let versionStatus = $state<VersionStatus | null>(null);

	onMount(() => {
		void api.version.get().then((status) => {
			versionStatus = status;
		}).catch(() => {
			// Version information is supplementary; settings remain usable when
			// the server cannot provide it.
		});
	});

	// The value the global-theme <select> shows. It has to be state this
	// component owns rather than `theme.globalTheme` read straight into the
	// markup: a one-way `value` prop is re-applied to the DOM only when the
	// expression behind it changes, and a failed save leaves theme.globalTheme
	// exactly as it was — so nothing would push the select off the admin's
	// rejected pick. Recording the pick here makes the revert a real change.
	// It stays a $derived so it keeps following the store: the async init()
	// load and every successful save drop the override and flow through.
	let globalThemeSelection = $derived(theme.globalTheme ?? '');

	// Bumped on every save attempt. Each attempt snapshots it before awaiting
	// and only writes the select or the error if it is still the newest — two
	// quick picks put two requests in flight, and an older one landing last
	// must not discard the newer pick or report a failure the newer save
	// already contradicted. Same shape as the store's globalWrites guard.
	let globalSaves = 0;

	async function saveGlobalTheme(value: string) {
		const attempt = ++globalSaves;
		globalThemeError = '';
		globalThemeSelection = value;
		try {
			await theme.setGlobal(value as (typeof theme.themes)[number]['id']);
		} catch {
			// A newer save has since been started — its outcome owns the UI.
			if (attempt !== globalSaves) return;
			globalThemeError = 'Failed to save the global theme.';
			globalThemeSelection = theme.globalTheme ?? '';
		}
	}

	const canCreateTokens = $derived(
		!auth.loading && !!auth.user && (auth.user.is_admin || !!auth.user.api_tokens_enabled),
	);

	async function doExport(e: SubmitEvent) {
		e.preventDefault();
		exportError = '';
		exportSubmitting = true;
		try {
			await api.export(exportPassword || undefined);
			exportPassword = '';
		} catch (err) {
			exportError = err instanceof ApiError && err.message
				? err.message
				: 'Export failed.';
		} finally {
			exportSubmitting = false;
		}
	}

	function selectImportArchive(event: Event) {
		importArchive = (event.currentTarget as HTMLInputElement).files?.[0] ?? null;
		importError = '';
		importSuccess = '';
	}

	async function doImport(event: SubmitEvent) {
		event.preventDefault();
		importError = '';
		importSuccess = '';
		if (!importArchive) {
			importError = 'Choose a Crapnote export ZIP to import.';
			return;
		}
		importSubmitting = true;
		try {
			const result = await api.import(importArchive, importPassword || undefined);
			importSuccess = `Imported ${result.imported_notes} ${result.imported_notes === 1 ? 'note' : 'notes'}.`;
			importPassword = '';
		} catch (err) {
			importError = err instanceof Error && err.message ? err.message : 'Import failed.';
		} finally {
			importSubmitting = false;
		}
	}

	// Required-field flags. Cleared as the user edits the field; toggled on
	// again whenever a submit attempt fails.
	let invalidNew = $state(false);
	let invalidConfirm = $state(false);

	function clearInvalid(field: 'new' | 'confirm') {
		if (field === 'new') invalidNew = false;
		else invalidConfirm = false;
	}

	async function changePassword(e: Event) {
		e.preventDefault();
		pwError = '';
		pwSuccess = '';
		invalidNew = !newPassword;
		invalidConfirm = !newPasswordConfirm;
		if (invalidNew || invalidConfirm) return;
		if (newPassword.length < 12) {
			pwError = 'New password must be at least 12 characters.';
			return;
		}
		if (newPassword !== newPasswordConfirm) {
			pwError = 'New passwords do not match.';
			return;
		}
		pwSubmitting = true;
		try {
			await api.auth.changePassword(newPassword);
			pwSuccess = 'Password updated.';
			newPassword = '';
			newPasswordConfirm = '';
		} catch (err) {
			if (err instanceof ApiError && err.status === 400) {
				pwError = 'New password is not acceptable. Use at least 12 characters.';
			} else {
				pwError = 'Failed to update password.';
			}
		} finally {
			pwSubmitting = false;
		}
	}

</script>

<svelte:head>
	<title>Settings — Crapnote</title>
</svelte:head>

<PageFrame title="Settings" tab="settings">
	<div
		class="settings"
		role="presentation"
		bind:this={scroller}
		onscroll={followScroll}
		onwheel={() => (picked = false)}
		ontouchmove={() => (picked = false)}
		onpointerdown={() => (picked = false)}
		onkeydown={() => (picked = false)}
	>
		<nav class="contents" aria-label="Settings sections">
			{#each sections as section (section.id)}
				<a
					href="#{section.id}"
					onclick={() => pick(section.id)}
					aria-current={reading === section.id ? 'true' : undefined}
				>{section.title}</a>
			{/each}
		</nav>

		<div class="sections">
			<Section id="appearance" title="Appearance">
				{#snippet hint()}How Crapnote looks on this device.{/snippet}
				<div class="themes" role="radiogroup" aria-label="Theme">
					{#each theme.themes as option (option.id)}
						<label class="theme">
							<input
								type="radio"
								name="theme"
								value={option.id}
								checked={theme.current === option.id}
								onchange={() => theme.set(option.id)}
							/>
							<!-- A small Crapnote, drawn from the theme's own tokens. -->
							<span class="swatch" data-theme={option.id} aria-hidden="true">
								<span class="swatch-rail"><i></i></span>
								<span class="swatch-list"><i></i><i></i><i></i></span>
								<span class="swatch-note"><b>Aa</b><i></i></span>
							</span>
							<span class="theme-name">{option.label}</span>
						</label>
					{/each}
				</div>
				{#if isAdmin}
					<div class="ui-field narrow global-theme">
						<label for="global-theme" class="ui-label">Global theme</label>
						<select
							id="global-theme"
							class="ui-input"
							value={globalThemeSelection}
							onchange={(e) => saveGlobalTheme(e.currentTarget.value)}
						>
							<option value="" disabled>Not set</option>
							{#each theme.themes as option (option.id)}
								<option value={option.id}>{option.label}</option>
							{/each}
						</select>
						{#if globalThemeError}<p role="alert" class="ui-message ui-message-error">{globalThemeError}</p>{/if}
						<p class="ui-hint">What every user sees until they pick a theme of their own.</p>
					</div>
				{/if}
			</Section>

			<Section id="password" title="Change password">
				{#snippet hint()}For this account. Signs you out of other sessions.{/snippet}
				<form class="form narrow" aria-label="Change account password" onsubmit={changePassword} novalidate>
					{#if pwError}<p role="alert" class="ui-message ui-message-error">{pwError}</p>{/if}
					{#if pwSuccess}<p role="status" class="ui-message">{pwSuccess}</p>{/if}
					<div class="ui-field">
						<label for="account-new-password" class="ui-label">New password</label>
						<PasswordInput
							id="account-new-password"
							name="account-new-password"
							autocomplete="new-password"
							bind:value={newPassword}
							disabled={pwSubmitting}
							invalid={invalidNew}
							oninput={() => clearInvalid('new')}
						/>
					</div>
					<div class="ui-field">
						<label for="account-new-password-confirmation" class="ui-label">Confirm new password</label>
						<PasswordInput
							id="account-new-password-confirmation"
							name="account-new-password-confirmation"
							autocomplete="new-password"
							bind:value={newPasswordConfirm}
							disabled={pwSubmitting}
							invalid={invalidConfirm}
							oninput={() => clearInvalid('confirm')}
						/>
					</div>
					<button type="submit" class="ui-btn ui-btn-primary" disabled={pwSubmitting}>
						{pwSubmitting ? 'Updating…' : 'Update password'}
					</button>
				</form>
			</Section>

			<Section id="shortcuts" title="Keyboard shortcuts" desktopOnly>
				{#snippet hint()}Stored on this device. Press <kbd class="ui-kbd">?</kbd> anywhere to see them all.{/snippet}
				<ShortcutEditor />
			</Section>

			<Section id="export" title="Export">
				{#snippet hint()}Everything you've written, as a ZIP of <code>.md</code> files.{/snippet}
				<form class="form narrow" aria-label="Export notes" autocomplete="off" onsubmit={doExport}>
					{#if exportError}<p role="alert" class="ui-message ui-message-error">{exportError}</p>{/if}
					<div class="ui-field">
						<label for="export-archive-secret" class="ui-label">Archive password (optional)</label>
						<input
							id="export-archive-secret"
							name="export-archive-secret"
							type="text"
							bind:value={exportPassword}
							autocomplete="off"
							autocapitalize="none"
							spellcheck={false}
							class="ui-input archive-secret-input"
							disabled={exportSubmitting}
						/>
					</div>
					<button type="submit" class="ui-btn ui-btn-primary" disabled={exportSubmitting}>
						{exportSubmitting ? 'Exporting…' : 'Export notes'}
					</button>
				</form>
			</Section>

			<Section id="import" title="Import">
				{#snippet hint()}Restore a Crapnote export as new notes.{/snippet}
				<form class="form narrow" aria-label="Import notes" autocomplete="off" onsubmit={doImport}>
					{#if importError}<p role="alert" class="ui-message ui-message-error">{importError}</p>{/if}
					{#if importSuccess}<p role="status" class="ui-message">{importSuccess}</p>{/if}
					<div class="ui-field">
						<label for="import-archive" class="ui-label">Crapnote export ZIP</label>
						<input
							id="import-archive"
							type="file"
							accept=".zip,application/zip"
							class="ui-input import-file"
							disabled={importSubmitting}
							onchange={selectImportArchive}
						/>
					</div>
					<div class="ui-field">
						<label for="import-archive-secret" class="ui-label">Export password (if encrypted)</label>
						<input
							id="import-archive-secret"
							name="import-archive-secret"
							type="text"
							autocomplete="off"
							autocapitalize="none"
							spellcheck={false}
							class="ui-input archive-secret-input"
							bind:value={importPassword}
							disabled={importSubmitting}
						/>
					</div>
					<button type="submit" class="ui-btn ui-btn-primary" disabled={importSubmitting || !importArchive}>
						{importSubmitting ? 'Importing…' : 'Import notes'}
					</button>
					{#if importSubmitting}
						<progress aria-label="Import progress" class="import-progress"></progress>
					{/if}
				</form>
				<p class="ui-hint">Imported notes start active, unstarred and unlocked, with fresh IDs and timestamps. Tags are not restored.</p>
				<details>
					<summary>Limits and older exports</summary>
					<p class="ui-hint">Limits: 100 MB compressed, 2,000 entries and 200 MB decompressed. The server accepts one import at a time. Uploads must finish within 2 minutes.</p>
					<p class="ui-hint">Relative image links not bundled in the ZIP are preserved. Legacy exports cannot identify removed image bundles.</p>
					<p class="ui-hint">Legacy exports with ambiguous title/body boundaries are rejected rather than changed. If this happens, remove boundary blank lines or shorten the source title, then export again.</p>
				</details>
			</Section>

			<Section id="developer" title="Developer">
				{#snippet hint()}API tokens for CLIs, scripts, and backups. Send one as <code>Authorization: Bearer cnp_…</code>{/snippet}
				<ApiTokens canCreate={canCreateTokens} authLoading={auth.loading} />
			</Section>

			{#if isAdmin}
				<Section id="administration" title="Administration">
					{#snippet hint()}Users and who can do what.{/snippet}
					<a href="/admin" class="ui-btn admin-link">
						<Users size={16} aria-hidden="true" />
						User management
						<ChevronRight size={16} aria-hidden="true" />
					</a>
				</Section>
			{/if}

			<footer class="account">
				<span>Signed in as <strong class="account-name">{auth.user?.username}</strong></span>
				{#if auth.user?.is_admin}<span class="ui-pill ui-pill-accent">Admin</span>{/if}
				<span class="version">
					Crapnote
					{#if versionStatus}
						<code class="ui-code">{versionStatus.version}</code>
					{:else}
						<span>Checking…</span>
					{/if}
				</span>
				{#if versionStatus?.update_available}
					<span class="ui-pill ui-pill-warn">
						{versionStatus.latest_version ? `${versionStatus.latest_version} available` : 'Update available'}
					</span>
				{/if}
			</footer>
		</div>
	</div>
</PageFrame>

<style>
	.settings {
		flex: 1;
		min-height: 0;
		display: flex;
		align-items: flex-start;
		gap: 3rem;
		padding: 0 2rem 0 0.625rem;
		overflow-y: auto;
		scroll-behavior: smooth;
		scrollbar-width: thin;
		scrollbar-color: var(--border-md) transparent;
	}
	@media (prefers-reduced-motion: reduce) {
		.settings { scroll-behavior: auto; }
	}

	.contents {
		position: sticky;
		top: 0;
		width: 12rem;
		flex-shrink: 0;
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
		padding-top: 1.375rem;
	}
	.contents a {
		padding: 0.4375rem 0.625rem;
		border-radius: var(--radius);
		font-size: 0.84375rem;
		color: var(--text-3);
		text-decoration: none;
	}
	.contents a:hover { background: var(--bg-hover); color: var(--text); }
	.contents a[aria-current] { background: var(--bg-select); color: var(--text); font-weight: 600; }

	.sections { flex: 1; min-width: 0; max-width: 46rem; }
	.narrow { max-width: 24rem; }
	.form { display: flex; flex-direction: column; align-items: stretch; gap: 0.875rem; }
	.form .ui-btn { align-self: flex-start; }
	.form + :global(.ui-hint) { margin-top: 1rem; }

	/* ── Theme picker ── */
	.themes { display: grid; grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr)); gap: 1rem; }
	.theme { position: relative; display: block; cursor: pointer; }
	.theme input { position: absolute; opacity: 0; pointer-events: none; }
	.theme-name { display: block; margin-top: 0.4375rem; font-size: 0.8125rem; color: var(--text-2); }
	.theme:has(:checked) .theme-name { font-weight: 600; color: var(--text); }
	.swatch {
		display: flex;
		height: 5.25rem;
		overflow: hidden;
		border: 1px solid var(--border-md);
		border-radius: var(--radius-lg);
		background: var(--bg);
	}
	/* The ring is the page's theme, not the swatch's, so it stands out alike on all. */
	.theme::before {
		content: '';
		position: absolute;
		inset: -4px -4px auto;
		height: calc(5.25rem + 8px);
		box-sizing: border-box;
		border: 2px solid transparent;
		border-radius: calc(var(--radius-lg) + 3px);
		pointer-events: none;
	}
	.theme:hover::before { border-color: var(--border-md); }
	.theme:has(:checked)::before { border-color: var(--accent); }
	.theme:has(:focus-visible)::before { outline: 2px solid var(--focus); outline-offset: 1px; }
	.swatch i { display: block; border-radius: var(--radius-round); }
	.swatch-rail { width: 14%; padding: 0.5rem 0.1875rem; background: var(--rail-bg); border-right: 1px solid var(--border); box-sizing: border-box; }
	.swatch-rail i { height: 0.6875rem; background: var(--rail-on-bg); border-radius: var(--radius); }
	.swatch-list { width: 34%; display: flex; flex-direction: column; gap: 0.375rem; padding: 0.5rem 0.375rem; background: var(--bg-alt); border-right: 1px solid var(--border); box-sizing: border-box; }
	.swatch-list i { height: 0.25rem; background: var(--text-4); }
	.swatch-list i:first-child { width: 70%; background: var(--accent); }
	.swatch-note { flex: 1; padding: 0.375rem 0.5rem; }
	.swatch-note b { display: block; margin-bottom: 0.375rem; font-family: var(--serif); font-weight: var(--prose-heading-weight); font-size: 1.125rem; line-height: 1.2; color: var(--text); }
	.swatch-note i { width: 80%; height: 0.1875rem; background: var(--border-md); }
	.global-theme { margin-top: 1.5rem; }

	/* ── Import ── */
	.import-file { padding: 0.25rem; cursor: pointer; }
	.import-file::file-selector-button {
		margin-right: 0.75rem;
		padding: 0.3125rem 0.75rem;
		border: 1px solid var(--border-md);
		border-radius: var(--radius);
		background: var(--bg-toolbar);
		color: var(--text);
		font: 500 0.75rem var(--sans);
		cursor: pointer;
	}
	.import-progress { width: 100%; accent-color: var(--accent); }
	details { margin-top: 0.75rem; font-size: 0.8125rem; color: var(--text-3); }
	summary { width: fit-content; cursor: pointer; }
	summary:hover { color: var(--text); }
	details .ui-hint { margin-top: 0.5rem; }

	.account {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 0.75rem;
		padding: 1.25rem 0 2.5rem;
		border-top: 1px solid var(--border);
		font-size: 0.8125rem;
		color: var(--text-3);
	}
	.account-name { color: var(--text); }
	.version { margin-left: auto; }

	@media (max-width: 900px) {
		.settings { gap: 1.5rem; }
		.contents { width: 9.5rem; }
	}
	@media (max-width: 640px) {
		.settings { display: block; padding: 0 1.25rem; }
		.contents { display: none; }
		.narrow { max-width: none; }
		.form .ui-btn { align-self: stretch; }
		.admin-link { width: 100%; }
		.themes { gap: 1.125rem 0.875rem; grid-template-columns: repeat(auto-fill, minmax(8.25rem, 1fr)); }
	}
</style>
