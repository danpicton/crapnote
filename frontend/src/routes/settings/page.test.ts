import { cleanup, render, screen, fireEvent, waitFor, within } from '@testing-library/svelte';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SvelteMap } from 'svelte/reactivity';
import SettingsPage from './+page.svelte';

const mockApi = vi.hoisted(() => ({
	auth: { changePassword: vi.fn() },
	import: vi.fn(),
	export: vi.fn(),
	tokens: { list: vi.fn().mockResolvedValue([]) },
	version: { get: vi.fn().mockResolvedValue({ version: 'v2.1.0', update_available: false }) },
}));
const mockAuth = vi.hoisted(() => ({
	user: { id: 1, username: 'alice', is_admin: false, created_at: '' } as {
		id: number;
		username: string;
		is_admin: boolean;
		created_at: string;
	} | null,
	loading: false,
}));
vi.mock('$lib/api', () => ({
	api: mockApi,
	ApiError: class ApiError extends Error {
		constructor(public status: number, message: string) {
			super(message);
		}
	},
}));

vi.mock('$lib/stores/auth.svelte', () => ({
	auth: mockAuth,
}));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));

vi.mock('$lib/components/MobileTabBar.svelte', () => ({
	default: (anchor: unknown, props: unknown) => { void anchor; void props; },
}));

// globalTheme is backed by a SvelteMap so the mock is reactive the way the
// real rune-based store is: theme.init() resolves its GET after mount, so a
// component reading globalTheme has to keep following it, not snapshot it.
// (A plain property would be read once and never invalidate anything.)
const themeSignals = new SvelteMap<string, string | null>();

// vi.mock is hoisted; use vi.hoisted so mockTheme is available inside the factory.
const mockTheme = vi.hoisted(() => ({
	current: 'light' as string,
	themes: [
		{ id: 'light', label: 'Light' },
		{ id: 'dark', label: 'Dark' },
		{ id: 'console-2001', label: 'Console 2001' },
		{ id: 'rosso', label: 'Rosso' },
		{ id: 'bianco', label: 'Bianco' },
		{ id: 'rawblock', label: 'Rawblock' },
		{ id: 'verdana', label: 'Verdana' },
	],
	get globalTheme(): string | null {
		return themeSignals.get('globalTheme') ?? null;
	},
	set globalTheme(value: string | null) {
		themeSignals.set('globalTheme', value);
	},
	set: vi.fn(),
	setGlobal: vi.fn(),
	toggle: vi.fn(),
	init: vi.fn(),
}));
vi.mock('$lib/stores/theme.svelte', () => ({ theme: mockTheme }));

describe('Settings page', () => {
	it('does not expose the archive secret as a browser credential field', () => {
		render(SettingsPage);

		const field = screen.getByLabelText('Archive password (optional)');
		expect(field).toHaveAttribute('id', 'export-archive-secret');
		expect(field).toHaveAttribute('name', 'export-archive-secret');
		expect(field).toHaveAttribute('type', 'text');
		expect(field).toHaveAttribute('autocomplete', 'off');
		expect(field).toHaveClass('archive-secret-input');
	});

	it('does not expose the import archive secret as a browser credential field', () => {
		render(SettingsPage);

		const field = screen.getByLabelText('Export password (if encrypted)');
		expect(field).toHaveAttribute('name', 'import-archive-secret');
		expect(field).toHaveAttribute('type', 'text');
		expect(field).toHaveAttribute('autocomplete', 'off');
		expect(field).toHaveClass('archive-secret-input');
		expect(field.closest('form')).toHaveAccessibleName('Import notes');
	});

	it('separates archive export from account-password submission', () => {
		render(SettingsPage);

		const exportForm = screen.getByLabelText('Archive password (optional)').closest('form');
		const accountForm = screen.getByLabelText('New password').closest('form');
		expect(exportForm).toHaveAccessibleName('Export notes');
		expect(accountForm).toHaveAccessibleName('Change account password');
		expect(exportForm).not.toBe(accountForm);
	});

	it('renders heading', () => {
		render(SettingsPage);
		expect(screen.getAllByRole('heading', { name: /settings/i }).length).toBeGreaterThan(0);
	});

	it('shows export notes button', () => {
		render(SettingsPage);
		expect(screen.getByRole('button', { name: /export notes/i })).toBeInTheDocument();
	});

	it('shows back link to notes', () => {
		render(SettingsPage);
		expect(screen.getAllByRole('link', { name: /back to notes/i }).length).toBeGreaterThan(0);
	});
});

describe('Settings — Import', () => {
	beforeEach(() => {
		mockApi.import.mockReset();
	});

	it('submits the selected archive and password and reports the imported count', async () => {
		mockApi.import.mockResolvedValueOnce({ imported_notes: 2 });
		render(SettingsPage);
		const archive = new File(['zip'], 'backup.zip', { type: 'application/zip' });
		await fireEvent.change(screen.getByLabelText(/crapnote export zip/i), {
			target: { files: [archive] },
		});
		await fireEvent.input(screen.getByLabelText(/export password/i), {
			target: { value: 'secret' },
		});
		await fireEvent.click(screen.getByRole('button', { name: /import notes/i }));

		await waitFor(() => expect(mockApi.import).toHaveBeenCalledWith(archive, 'secret'));
		expect(await screen.findByRole('status')).toHaveTextContent('Imported 2 notes.');
	});

	it('shows progress and disables the controls while importing', async () => {
		let finish: (value: { imported_notes: number }) => void = () => {};
		mockApi.import.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
		render(SettingsPage);
		await fireEvent.change(screen.getByLabelText(/crapnote export zip/i), {
			target: { files: [new File(['zip'], 'backup.zip') ] },
		});
		await fireEvent.click(screen.getByRole('button', { name: /import notes/i }));

		expect(await screen.findByRole('progressbar')).toBeInTheDocument();
		expect(screen.getByRole('button', { name: /importing/i })).toBeDisabled();
		finish({ imported_notes: 1 });
		await waitFor(() => expect(screen.queryByRole('progressbar')).toBeNull());
	});

	it('shows an actionable server failure without a success result', async () => {
		mockApi.import.mockRejectedValueOnce(new Error('wrong password; try again'));
		render(SettingsPage);
		await fireEvent.change(screen.getByLabelText(/crapnote export zip/i), {
			target: { files: [new File(['zip'], 'backup.zip')] },
		});
		await fireEvent.click(screen.getByRole('button', { name: /import notes/i }));

		expect(await screen.findByRole('alert')).toHaveTextContent('wrong password; try again');
		expect(screen.queryByText(/imported \d+ notes/i)).toBeNull();
	});

	it('documents metadata and archive limits that cannot be restored', () => {
		render(SettingsPage);
		expect(screen.getByText(/active, unstarred and unlocked/i)).toBeInTheDocument();
		expect(screen.getByText(/fresh IDs and timestamps/i)).toBeInTheDocument();
		expect(screen.getByText(/tags are not restored/i)).toBeInTheDocument();
		expect(screen.getByText(/100 MB compressed/i)).toBeInTheDocument();
		expect(screen.getByText(/2,000 entries/i)).toBeInTheDocument();
		expect(screen.getByText(/200 MB decompressed/i)).toBeInTheDocument();
		expect(screen.getByText(/ambiguous title\/body boundaries/i)).toBeInTheDocument();
		expect(screen.getByText(/one import at a time/i)).toBeInTheDocument();
		expect(screen.getByText(/uploads must finish within 2 minutes/i)).toBeInTheDocument();
		expect(screen.getByText(/relative image links not bundled in the ZIP are preserved/i)).toBeInTheDocument();
		expect(screen.getByText(/legacy exports cannot identify removed image bundles/i)).toBeInTheDocument();
	});
});

describe('Settings — Export', () => {
	beforeEach(() => {
		mockApi.export.mockReset();
	});

	it('clears the archive password without persisting it after a successful export', async () => {
		mockApi.export.mockResolvedValueOnce(undefined);
		localStorage.clear();
		sessionStorage.clear();
		render(SettingsPage);
		const field = screen.getByLabelText('Archive password (optional)') as HTMLInputElement;

		await fireEvent.input(field, { target: { value: 'archive-secret' } });
		await fireEvent.click(screen.getByRole('button', { name: 'Export notes' }));

		await waitFor(() => {
			expect(mockApi.export).toHaveBeenCalledWith('archive-secret');
			expect(field.value).toBe('');
		});
		expect(localStorage).toHaveLength(0);
		expect(sessionStorage).toHaveLength(0);
	});
});

// The Administration → User management link is gated on auth.user?.is_admin.
// A previous bug returned {status:"ok"} from POST /api/auth/login, so on a
// fresh login the SPA stored a user object with no is_admin field and the
// link stayed hidden until refresh. These tests guard the gate itself.
describe('Settings — account footer', () => {
	beforeEach(() => {
		mockAuth.user = { id: 1, username: 'alice', is_admin: false, created_at: '' };
		mockApi.version.get.mockResolvedValue({ version: 'v2.1.0', update_available: false });
	});

	it('shows account and version information in a footer after the settings sections', async () => {
		const { container } = render(SettingsPage);

		expect(await screen.findByText('v2.1.0')).toBeInTheDocument();
		expect(screen.getByText('alice')).toBeInTheDocument();
		expect(screen.queryByRole('heading', { name: /account & app/i })).toBeNull();
		const footer = screen.getByRole('contentinfo');
		const developerSection = screen.getByRole('heading', { name: /developer/i }).closest('section');
		expect(developerSection && (developerSection.compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING)).toBeTruthy();
		expect(container.textContent).not.toContain('· User');
		expect(screen.queryByText('Update available')).toBeNull();
	});

	it('labels an administrator', async () => {
		mockAuth.user = { id: 1, username: 'admin', is_admin: true, created_at: '' };
		render(SettingsPage);
		expect(await screen.findByText('Admin')).toBeInTheDocument();
	});

	it('shows the available version unobtrusively when a newer release exists', async () => {
		mockApi.version.get.mockResolvedValue({
			version: 'v2.1.0',
			latest_version: 'v2.2.0',
			update_available: true,
		});
		render(SettingsPage);

		expect(await screen.findByText('v2.2.0 available')).toBeInTheDocument();
		expect(screen.queryByText('Update available')).toBeNull();
	});
});

describe('Settings — Administration link', () => {
	it('shows the User management link when the user is an admin', () => {
		mockAuth.user = { id: 1, username: 'admin', is_admin: true, created_at: '' };
		render(SettingsPage);
		expect(screen.getByRole('link', { name: /user management/i })).toBeInTheDocument();
	});

	it('hides the User management link when the user is not an admin', () => {
		mockAuth.user = { id: 1, username: 'alice', is_admin: false, created_at: '' };
		render(SettingsPage);
		expect(screen.queryByRole('link', { name: /user management/i })).toBeNull();
	});

	it('hides the User management link when auth.user is null', () => {
		mockAuth.user = null;
		render(SettingsPage);
		expect(screen.queryByRole('link', { name: /user management/i })).toBeNull();
		// Restore for subsequent tests in this file that assume a logged-in user.
		mockAuth.user = { id: 1, username: 'alice', is_admin: false, created_at: '' };
	});
});

describe('Settings — Appearance', () => {
	it('shows an Appearance section heading', () => {
		render(SettingsPage);
		expect(screen.getByRole('heading', { name: /appearance/i })).toBeInTheDocument();
	});

	it('does not include the note body text-size control', () => {
		render(SettingsPage);
		expect(screen.queryByRole('combobox', { name: /text size/i })).not.toBeInTheDocument();
	});

	const themes = () => within(screen.getByRole('radiogroup', { name: 'Theme' })).getAllByRole('radio');

	it('offers every theme', () => {
		render(SettingsPage);
		expect(themes().map((r) => (r as HTMLInputElement).value)).toEqual(
			['light', 'dark', 'console-2001', 'rosso', 'bianco', 'rawblock', 'verdana']);
	});

	it('draws each choice in its own theme', () => {
		render(SettingsPage);
		for (const radio of themes()) {
			expect(radio.closest('label')?.querySelector('[data-theme]'))
				.toHaveAttribute('data-theme', (radio as HTMLInputElement).value);
		}
	});

	it('marks the current theme', () => {
		mockTheme.current = 'console-2001';
		render(SettingsPage);
		expect(screen.getByRole('radio', { name: 'Console 2001' })).toBeChecked();
	});

	it('changes the theme as soon as one is picked', async () => {
		mockTheme.current = 'light';
		mockTheme.set = vi.fn();
		render(SettingsPage);
		await fireEvent.click(screen.getByRole('radio', { name: 'Console 2001' }));
		expect(mockTheme.set).toHaveBeenCalledWith('console-2001');
	});
});

describe('Settings — finding a section', () => {
	const contents = () => within(screen.getByRole('navigation', { name: 'Settings sections' }))
		.getAllByRole('link');

	it('links to every section on the page', () => {
		const { container } = render(SettingsPage);
		const targets = contents().map((a) => a.getAttribute('href')!);
		const sections = [...container.querySelectorAll('section')].map((s) => `#${s.id}`);
		expect(targets).toEqual(sections);
	});

	it('marks the section that was picked', async () => {
		render(SettingsPage);
		const developer = contents().find((a) => a.textContent === 'Developer')!;

		await fireEvent.click(developer);

		expect(contents().filter((a) => a.hasAttribute('aria-current'))).toEqual([developer]);
	});

	it('lists Administration only for an administrator', () => {
		render(SettingsPage);
		expect(contents().map((a) => a.textContent)).not.toContain('Administration');

		mockAuth.user = { id: 1, username: 'admin', is_admin: true, created_at: '' };
		cleanup();
		render(SettingsPage);
		expect(contents().map((a) => a.textContent)).toContain('Administration');
		mockAuth.user = { id: 1, username: 'alice', is_admin: false, created_at: '' };
	});
});

describe('Settings — Global theme (admin)', () => {
	beforeEach(() => {
		mockAuth.user = { id: 1, username: 'admin', is_admin: true, created_at: '' };
		mockTheme.globalTheme = null;
		mockTheme.setGlobal = vi.fn().mockResolvedValue(undefined);
	});

	afterEach(() => {
		// Later suites assume a plain logged-in user.
		mockAuth.user = { id: 1, username: 'alice', is_admin: false, created_at: '' };
	});

	it('shows the global theme selector for admins', () => {
		render(SettingsPage);
		expect(screen.getByRole('combobox', { name: /global theme/i })).toBeInTheDocument();
	});

	it('hides the global theme selector for non-admins', () => {
		mockAuth.user = { id: 2, username: 'alice', is_admin: false, created_at: '' };
		render(SettingsPage);
		expect(screen.queryByRole('combobox', { name: /global theme/i })).toBeNull();
	});

	it('shows "Not set" when no global theme is stored', () => {
		render(SettingsPage);
		const select = screen.getByRole('combobox', { name: /global theme/i }) as HTMLSelectElement;
		expect(select.value).toBe('');
	});

	it('selects the stored global theme', () => {
		mockTheme.globalTheme = 'rosso';
		render(SettingsPage);
		const select = screen.getByRole('combobox', { name: /global theme/i }) as HTMLSelectElement;
		expect(select.value).toBe('rosso');
	});

	it('calls theme.setGlobal() with the chosen theme on change', async () => {
		render(SettingsPage);
		const select = screen.getByRole('combobox', { name: /global theme/i });
		await fireEvent.change(select, { target: { value: 'bianco' } });
		await waitFor(() => {
			expect(mockTheme.setGlobal).toHaveBeenCalledWith('bianco');
		});
	});

	// A failed save must not leave the select showing a value the server does
	// not hold: the DOM is the admin's only signal of what the global theme is.
	it('reverts the select to the stored global theme when the save fails', async () => {
		mockTheme.globalTheme = 'rosso';
		mockTheme.setGlobal = vi.fn().mockRejectedValue(new Error('boom'));
		render(SettingsPage);
		const select = screen.getByRole('combobox', { name: /global theme/i }) as HTMLSelectElement;

		await fireEvent.change(select, { target: { value: 'bianco' } });

		await waitFor(() => {
			expect(screen.getByText('Failed to save the global theme.')).toBeInTheDocument();
		});
		expect(select.value).toBe('rosso');
	});

	it('reverts the select to "Not set" when the save fails and no global theme is stored', async () => {
		mockTheme.globalTheme = null;
		mockTheme.setGlobal = vi.fn().mockRejectedValue(new Error('boom'));
		render(SettingsPage);
		const select = screen.getByRole('combobox', { name: /global theme/i }) as HTMLSelectElement;

		await fireEvent.change(select, { target: { value: 'bianco' } });

		await waitFor(() => {
			expect(screen.getByText('Failed to save the global theme.')).toBeInTheDocument();
		});
		expect(select.value).toBe('');
		expect(select.selectedOptions[0]?.textContent).toBe('Not set');
	});

	// Guards against a revert that wedges the select: the reverting assignment
	// must not stop a later pick from sticking.
	it('lets a later successful save update the select and clear the error', async () => {
		mockTheme.globalTheme = 'rosso';
		mockTheme.setGlobal = vi.fn().mockRejectedValue(new Error('boom'));
		render(SettingsPage);
		const select = screen.getByRole('combobox', { name: /global theme/i }) as HTMLSelectElement;

		await fireEvent.change(select, { target: { value: 'bianco' } });
		await waitFor(() => {
			expect(screen.getByText('Failed to save the global theme.')).toBeInTheDocument();
		});

		// Mirrors the real store, which updates globalTheme once the PUT lands.
		mockTheme.setGlobal = vi.fn().mockImplementation(async (id: string) => {
			mockTheme.globalTheme = id;
		});
		await fireEvent.change(select, { target: { value: 'verdana' } });

		await waitFor(() => {
			expect(screen.queryByText('Failed to save the global theme.')).toBeNull();
		});
		expect(mockTheme.setGlobal).toHaveBeenCalledWith('verdana');
		expect(select.value).toBe('verdana');
	});

	// theme.init() resolves its GET after mount, so the select has to keep
	// tracking the store rather than snapshotting it at mount — including
	// after a failed save has pushed a reverted value into it.
	it('follows a global theme that lands after the page has mounted', async () => {
		mockTheme.globalTheme = null;
		render(SettingsPage);
		const select = screen.getByRole('combobox', { name: /global theme/i }) as HTMLSelectElement;
		expect(select.value).toBe('');

		mockTheme.globalTheme = 'rawblock';

		await waitFor(() => {
			expect(select.value).toBe('rawblock');
		});
	});

	it('still follows the store after a failed save has reverted the select', async () => {
		mockTheme.globalTheme = 'rosso';
		mockTheme.setGlobal = vi.fn().mockRejectedValue(new Error('boom'));
		render(SettingsPage);
		const select = screen.getByRole('combobox', { name: /global theme/i }) as HTMLSelectElement;

		await fireEvent.change(select, { target: { value: 'bianco' } });
		await waitFor(() => {
			expect(select.value).toBe('rosso');
		});

		// Another admin's change arrives (or init() finally resolves).
		mockTheme.globalTheme = 'verdana';

		await waitFor(() => {
			expect(select.value).toBe('verdana');
		});
	});

	// Two saves in flight at once: only the newest may write the select or the
	// error. An older request that rejects after a newer one has succeeded must
	// not revert the admin's newer, saved pick or claim a failure for it.
	it('ignores a stale rejection that lands after a newer save succeeded', async () => {
		mockTheme.globalTheme = 'rosso';
		let rejectFirst: (err: Error) => void = () => {};
		mockTheme.setGlobal = vi.fn().mockImplementation(async (id: string) => {
			if (id === 'bianco') {
				await new Promise((_, reject) => {
					rejectFirst = reject;
				});
				return;
			}
			mockTheme.globalTheme = id;
		});
		render(SettingsPage);
		const select = screen.getByRole('combobox', { name: /global theme/i }) as HTMLSelectElement;

		await fireEvent.change(select, { target: { value: 'bianco' } });
		await fireEvent.change(select, { target: { value: 'verdana' } });
		await waitFor(() => {
			expect(select.value).toBe('verdana');
		});

		rejectFirst(new Error('boom'));
		await waitFor(() => {
			expect(mockTheme.setGlobal).toHaveBeenCalledTimes(2);
		});

		expect(select.value).toBe('verdana');
		expect(screen.queryByText('Failed to save the global theme.')).toBeNull();
	});

	// The mirror case: an older request that *succeeds* late must not pull the
	// select off the newer, saved pick. The select follows theme.globalTheme, so
	// the mock mirrors the real store: saves are serialised (the newer request
	// waits for the earlier one to settle) and only the newest pick's outcome
	// writes globalTheme (theme.svelte.test.ts, 'an older save that succeeds
	// while a newer save is pending does not apply its value'). Without that
	// store guard globalTheme would land on 'bianco' here and drag the select
	// back with it.
	it('ignores a stale success that lands after a newer save succeeded', async () => {
		mockTheme.globalTheme = 'rosso';
		// Both requests are held until the first (bianco) one settles.
		let firstGateResolve: () => void = () => {};
		const firstGate = new Promise<void>((resolve) => {
			firstGateResolve = resolve;
		});
		let saves = 0;
		mockTheme.setGlobal = vi.fn().mockImplementation(async (id: string) => {
			const attempt = ++saves;
			// Mirror the store's serialisation: the newer save's request waits
			// for the earlier one (bianco) to settle before it is sent.
			await firstGate;
			if (attempt !== saves) return;
			mockTheme.globalTheme = id;
		});
		render(SettingsPage);
		const select = screen.getByRole('combobox', { name: /global theme/i }) as HTMLSelectElement;

		await fireEvent.change(select, { target: { value: 'bianco' } });
		await fireEvent.change(select, { target: { value: 'verdana' } });
		await waitFor(() => {
			expect(select.value).toBe('verdana');
		});

		firstGateResolve();
		await waitFor(() => {
			// Both requests have settled; the stale first one applied nothing.
			expect(mockTheme.globalTheme).toBe('verdana');
		});

		expect(select.value).toBe('verdana');
		expect(screen.queryByText('Failed to save the global theme.')).toBeNull();
	});

	// The failure side of the same race: the first pick's save succeeds, the
	// newer pick's save fails. The first value is what the server now holds,
	// so the select must revert to *it* — not to the theme stored before
	// either pick — while the newer save's error stays visible. The mock
	// mirrors the fixed store: saves are serialised, a stale success is
	// recorded but not applied, and the newest save's failure reconciles
	// globalTheme to the last confirmed value before rethrowing
	// (theme.svelte.test.ts, 'falls back to an earlier confirmed save when the
	// newest save fails').
	it('reverts the select to the earlier confirmed save when the newest save fails', async () => {
		mockTheme.globalTheme = 'rosso';
		let gateResolve: () => void = () => {};
		const gate = new Promise<void>((resolve) => {
			gateResolve = resolve;
		});
		let saves = 0;
		let confirmed: string | null = null;
		mockTheme.setGlobal = vi.fn().mockImplementation(async (id: string) => {
			const attempt = ++saves;
			await gate;
			if (id === 'verdana') {
				// Newest save fails: fall back to the last confirmed value.
				if (attempt === saves) mockTheme.globalTheme = confirmed;
				throw new Error('boom');
			}
			confirmed = id;
			if (attempt !== saves) return; // stale success: recorded, not applied
			mockTheme.globalTheme = id;
		});
		render(SettingsPage);
		const select = screen.getByRole('combobox', { name: /global theme/i }) as HTMLSelectElement;

		await fireEvent.change(select, { target: { value: 'bianco' } });
		await fireEvent.change(select, { target: { value: 'verdana' } });
		await waitFor(() => {
			expect(select.value).toBe('verdana');
		});

		gateResolve();
		await waitFor(() => {
			expect(screen.getByText('Failed to save the global theme.')).toBeInTheDocument();
		});

		// bianco reached the server before verdana failed, so bianco — not the
		// pre-pick 'rosso' — is what the select must show.
		expect(select.value).toBe('bianco');
	});

});

describe('Settings — Change password', () => {
	beforeEach(() => {
		mockApi.auth.changePassword.mockReset();
	});

	it('gives account-password fields explicit semantics distinct from archive export', () => {
		render(SettingsPage);

		const newPassword = screen.getByLabelText('New password');
		const confirmation = screen.getByLabelText('Confirm new password');
		expect(newPassword).toHaveAttribute('id', 'account-new-password');
		expect(newPassword).toHaveAttribute('name', 'account-new-password');
		expect(confirmation).toHaveAttribute('id', 'account-new-password-confirmation');
		expect(confirmation).toHaveAttribute('name', 'account-new-password-confirmation');
	});

	it('shows a change password section', () => {
		render(SettingsPage);
		expect(screen.getByRole('heading', { name: /change password/i })).toBeInTheDocument();
	});

	it('calls api.auth.changePassword when both fields match', async () => {
		mockApi.auth.changePassword.mockResolvedValueOnce(undefined);
		render(SettingsPage);

		await fireEvent.input(screen.getByLabelText('New password'), {
			target: { value: 'newpassword345' },
		});
		await fireEvent.input(screen.getByLabelText(/confirm new password/i), {
			target: { value: 'newpassword345' },
		});
		await fireEvent.click(screen.getByRole('button', { name: /update password/i }));

		await waitFor(() => {
			expect(mockApi.auth.changePassword).toHaveBeenCalledWith('newpassword345');
		});
	});

	it('rejects when the new password and confirmation differ', async () => {
		render(SettingsPage);

		await fireEvent.input(screen.getByLabelText('New password'), {
			target: { value: 'newpassword345' },
		});
		await fireEvent.input(screen.getByLabelText(/confirm new password/i), {
			target: { value: 'something-else' },
		});
		await fireEvent.click(screen.getByRole('button', { name: /update password/i }));

		await waitFor(() => {
			expect(screen.getByRole('alert').textContent).toMatch(/match/i);
		});
		expect(mockApi.auth.changePassword).not.toHaveBeenCalled();
	});

	it('rejects new passwords shorter than 12 characters client-side', async () => {
		render(SettingsPage);
		await fireEvent.input(screen.getByLabelText('New password'), {
			target: { value: 'short' },
		});
		await fireEvent.input(screen.getByLabelText(/confirm new password/i), {
			target: { value: 'short' },
		});
		await fireEvent.click(screen.getByRole('button', { name: /update password/i }));

		await waitFor(() => {
			expect(screen.getByRole('alert').textContent).toMatch(/12 characters/i);
		});
		expect(mockApi.auth.changePassword).not.toHaveBeenCalled();
	});

	// Required-field UI: empty New / Confirm fields get .pw-wrap-invalid on
	// submit. The class is what the global mobile rule + PasswordInput
	// component scope key off of to paint the row red.
	it('flags both empty password fields with .pw-wrap-invalid on empty submit', async () => {
		render(SettingsPage);

		await fireEvent.click(screen.getByRole('button', { name: /update password/i }));

		const newPw = screen.getByLabelText('New password');
		const confirmPw = screen.getByLabelText(/confirm new password/i);
		await waitFor(() =>
			expect(newPw.closest('.pw-wrap')?.classList.contains('pw-wrap-invalid')).toBe(true),
		);
		expect(confirmPw.closest('.pw-wrap')?.classList.contains('pw-wrap-invalid')).toBe(true);
		expect(mockApi.auth.changePassword).not.toHaveBeenCalled();
	});
});
