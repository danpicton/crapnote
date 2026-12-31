import { render, screen, fireEvent, waitFor, within } from '@testing-library/svelte';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ArchivePage from './+page.svelte';

vi.mock('$lib/api', () => {
	class ApiError extends Error {
		constructor(public readonly status: number, message: string) { super(message); this.name = 'ApiError'; }
	}
	class OfflineError extends ApiError {
		constructor(message = 'offline') { super(503, message); this.name = 'OfflineError'; }
	}
	return {
	ApiError,
	OfflineError,
	api: {
		notes: {
			listArchived: vi.fn(),
			unarchive: vi.fn(),
			delete: vi.fn(),
		},
	},
};
});
vi.mock('$lib/components/Editor.svelte', async () => ({
	default: (await import('../../__mocks__/ReadonlyEditor.svelte')).default,
}));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));

import { api, ApiError, OfflineError } from '$lib/api';

const mockNote = (overrides = {}) => ({
	id: 1, title: 'Archived Note', body: '', starred: false, archived: true, locked: false,
	created_at: '2024-01-01T00:00:00Z', updated_at: '2024-01-01T00:00:00Z',
	...overrides,
});

// The open note's title shows in the reading pane as well as the list.
const row = (title: string) => within(screen.getByRole('list')).getByText(title);
const queryRow = (title: string) => {
	const list = screen.queryByRole('list');
	return list && within(list).queryByText(title);
};

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(api.notes.listArchived).mockResolvedValue([mockNote()]);
});

describe('Archive page', () => {
	it('renders heading', async () => {
		render(ArchivePage);
		await waitFor(() => expect(screen.getByRole('heading', { name: /archive/i })).toBeInTheDocument());
	});

	it('navigates home on Escape key', async () => {
		const { goto } = await import('$app/navigation');
		render(ArchivePage);
		await fireEvent.keyDown(window, { key: 'Escape' });
		expect(goto).toHaveBeenCalledWith('/');
	});

	it('shows archived note titles', async () => {
		render(ArchivePage);
		await waitFor(() => expect(row('Archived Note')).toBeInTheDocument());
	});

	it('searches archived note titles and bodies as the user types', async () => {
		vi.mocked(api.notes.listArchived)
			.mockResolvedValueOnce([mockNote(), mockNote({ id: 2, title: 'Other note' })])
			.mockResolvedValueOnce([mockNote()]);
		render(ArchivePage);
		const input = await screen.findByRole('searchbox', { name: /search archive/i });

		await fireEvent.input(input, { target: { value: 'eleph' } });

		await waitFor(() => expect(api.notes.listArchived).toHaveBeenLastCalledWith(
			{ search: 'eleph' }, expect.any(AbortSignal)
		));
	});

	it('shows no results and clearing search restores the archive', async () => {
		vi.mocked(api.notes.listArchived)
			.mockResolvedValueOnce([mockNote()])
			.mockResolvedValueOnce([])
			.mockResolvedValueOnce([mockNote()]);
		render(ArchivePage);
		const input = await screen.findByRole('searchbox', { name: /search archive/i });
		await fireEvent.input(input, { target: { value: 'missing' } });
		await screen.findByText(/no archived notes match/i);

		await fireEvent.click(screen.getByRole('button', { name: /clear search/i }));

		await waitFor(() => expect(row('Archived Note')).toBeInTheDocument());
		expect(input).toHaveValue('');
		expect(api.notes.listArchived).toHaveBeenLastCalledWith({}, expect.any(AbortSignal));
	});

	it('restores a note from filtered results', async () => {
		vi.mocked(api.notes.listArchived)
			.mockResolvedValueOnce([mockNote(), mockNote({ id: 2, title: 'Matching note' })])
			.mockResolvedValueOnce([mockNote({ id: 2, title: 'Matching note' })]);
		vi.mocked(api.notes.unarchive).mockResolvedValueOnce(undefined);
		render(ArchivePage);
		await fireEvent.input(await screen.findByRole('searchbox', { name: /search archive/i }), {
			target: { value: 'matching' },
		});
		await waitFor(() => row('Matching note'));

		await fireEvent.click(screen.getByRole('button', { name: /restore from archive/i }));

		await waitFor(() => expect(api.notes.unarchive).toHaveBeenCalledWith(2));
	});

	it('does not resurrect a restored note when an older search finishes', async () => {
		let resolveSearch!: (notes: ReturnType<typeof mockNote>[]) => void;
		const searchResponse = new Promise<ReturnType<typeof mockNote>[]>((resolve) => {
			resolveSearch = resolve;
		});
		vi.mocked(api.notes.listArchived)
			.mockResolvedValueOnce([mockNote()])
			.mockReturnValueOnce(searchResponse);
		vi.mocked(api.notes.unarchive).mockResolvedValueOnce(undefined);
		render(ArchivePage);
		const input = await screen.findByRole('searchbox', { name: /search archive/i });
		await waitFor(() => row('Archived Note'));
		await fireEvent.input(input, { target: { value: 'archived' } });
		await fireEvent.click(screen.getByRole('button', { name: /restore from archive/i }));
		await waitFor(() => expect(queryRow('Archived Note')).toBeNull());

		resolveSearch([mockNote()]);
		await searchResponse;
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(queryRow('Archived Note')).toBeNull();
	});

	it('does not resurrect a deleted note when an older search finishes', async () => {
		let resolveSearch!: (notes: ReturnType<typeof mockNote>[]) => void;
		const searchResponse = new Promise<ReturnType<typeof mockNote>[]>((resolve) => {
			resolveSearch = resolve;
		});
		vi.mocked(api.notes.listArchived)
			.mockResolvedValueOnce([mockNote()])
			.mockReturnValueOnce(searchResponse);
		vi.mocked(api.notes.delete).mockResolvedValueOnce(undefined);
		render(ArchivePage);
		const input = await screen.findByRole('searchbox', { name: /search archive/i });
		await waitFor(() => row('Archived Note'));
		await fireEvent.input(input, { target: { value: 'archived' } });
		await fireEvent.click(screen.getByTitle('Move to Trash'));
		await waitFor(() => expect(queryRow('Archived Note')).toBeNull());

		resolveSearch([mockNote()]);
		await searchResponse;
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(queryRow('Archived Note')).toBeNull();
	});

	it('deletes a note from filtered results', async () => {
		vi.mocked(api.notes.listArchived)
			.mockResolvedValueOnce([mockNote(), mockNote({ id: 2, title: 'Matching note' })])
			.mockResolvedValueOnce([mockNote({ id: 2, title: 'Matching note' })]);
		vi.mocked(api.notes.delete).mockResolvedValueOnce(undefined);
		render(ArchivePage);
		await fireEvent.input(await screen.findByRole('searchbox', { name: /search archive/i }), {
			target: { value: 'matching' },
		});
		await waitFor(() => row('Matching note'));

		await fireEvent.click(screen.getByTitle('Move to Trash'));

		await waitFor(() => expect(api.notes.delete).toHaveBeenCalledWith(2));
	});

	it('shows empty state when archive is empty', async () => {
		vi.mocked(api.notes.listArchived).mockResolvedValue([]);
		render(ArchivePage);
		await waitFor(() => expect(screen.getByText(/archive is empty/i)).toBeInTheDocument());
	});

	it('calls unarchive on restore click', async () => {
		vi.mocked(api.notes.unarchive).mockResolvedValueOnce(undefined);
		render(ArchivePage);
		await waitFor(() => row('Archived Note'));
		await fireEvent.click(screen.getByRole('button', { name: /restore from archive/i }));
		await waitFor(() => expect(api.notes.unarchive).toHaveBeenCalledWith(1));
	});

	it('calls delete on delete click', async () => {
		vi.mocked(api.notes.delete).mockResolvedValueOnce(undefined);
		render(ArchivePage);
		await waitFor(() => row('Archived Note'));
		await fireEvent.click(screen.getByTitle('Move to Trash'));
		await waitFor(() => expect(api.notes.delete).toHaveBeenCalledWith(1));
	});
});

describe('Locked archived notes', () => {
	it('hides desktop and swipe delete actions for a locked note', async () => {
		vi.mocked(api.notes.listArchived).mockResolvedValue([mockNote({ locked: true })]);

		const { container } = render(ArchivePage);
		await waitFor(() => row('Archived Note'));

		expect(screen.queryByTitle('Move to Trash')).not.toBeInTheDocument();
		expect(container.querySelector('.mob-swipe-delete')).toBeNull();
		expect(screen.getByTitle('Restore from archive')).toBeInTheDocument();
	});

	it('keeps a stale note visible and explains a 423 delete rejection', async () => {
		vi.mocked(api.notes.delete).mockRejectedValue(new ApiError(423, 'locked'));
		render(ArchivePage);
		await waitFor(() => row('Archived Note'));

		await fireEvent.click(screen.getByTitle('Move to Trash'));

		await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/unlock/i));
		expect(row('Archived Note')).toBeInTheDocument();
	});

	it('still deletes an unlocked note', async () => {
		render(ArchivePage);
		await waitFor(() => row('Archived Note'));

		await fireEvent.click(screen.getByTitle('Move to Trash'));

		await waitFor(() => expect(api.notes.delete).toHaveBeenCalledWith(1));
	});
});

describe('Archive page offline', () => {
	it('shows an offline notice instead of spinning when the fetch fails offline', async () => {
		vi.mocked(api.notes.listArchived).mockRejectedValue(new OfflineError());

		render(ArchivePage);

		await waitFor(() =>
			expect(screen.getByText(/aren't available offline/i)).toBeInTheDocument()
		);
		expect(screen.queryByText(/loading/i)).not.toBeInTheDocument();
	});

	it('a genuine server failure shows an error, not a misleading offline notice', async () => {
		vi.mocked(api.notes.listArchived).mockRejectedValue(new Error('boom'));

		render(ArchivePage);

		await waitFor(() =>
			expect(screen.getByText(/couldn't load archived notes/i)).toBeInTheDocument()
		);
		expect(screen.queryByText(/aren't available offline/i)).not.toBeInTheDocument();
	});
});

describe('Reading archived notes', () => {
	beforeEach(() => {
		vi.mocked(api.notes.listArchived).mockResolvedValue([
			mockNote({ body: 'First body' }),
			mockNote({ id: 2, title: 'Second', body: 'Second body' }),
			mockNote({ id: 3, title: 'Third', body: 'Third body' }),
		]);
	});

	it('opens the first note beside the list, and any other on click', async () => {
		render(ArchivePage);
		expect(await screen.findByTestId('reader')).toHaveTextContent('First body');

		await fireEvent.click(row('Second'));

		expect(screen.getByTestId('reader')).toHaveTextContent('Second body');
		expect(screen.getByRole('heading', { name: 'Second' })).toBeInTheDocument();
	});

	it('moves on to the next note after acting on the open one', async () => {
		vi.mocked(api.notes.unarchive).mockResolvedValueOnce(undefined);
		render(ArchivePage);
		await waitFor(() => row('Second'));
		await fireEvent.click(row('Second'));

		await fireEvent.click(screen.getByRole('button', { name: 'Restore' }));

		await waitFor(() => expect(screen.getByTestId('reader')).toHaveTextContent('Third body'));
		expect(api.notes.unarchive).toHaveBeenCalledWith(2);
	});

	it('opens a note on its own screen on a phone', async () => {
		vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
		const { goto } = await import('$app/navigation');
		render(ArchivePage);
		await waitFor(() => row('Second'));

		await fireEvent.click(row('Second'));

		expect(goto).toHaveBeenCalledWith('/archive/2');
		expect(screen.queryByTestId('reader')).toBeNull();
		vi.unstubAllGlobals();
	});
});
