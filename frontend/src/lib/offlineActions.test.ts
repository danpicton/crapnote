import { describe, it, expect, beforeEach } from 'vitest';
import 'fake-indexeddb/auto';
import { markNoteDeletedOffline, markNoteArchivedOffline, markNoteFlagsOffline } from './offlineActions';
import { openOfflineDB, getNote, upsertNote, deleteOfflineDB, setOfflineOwner } from './offlineDB';
import { OfflineOwnershipError } from './localData';
import type { Note } from './api';

const serverNote = (overrides: Partial<Note> = {}): Note => ({
	id: 10,
	title: 'T',
	body: 'B',
	starred: false,
	archived: false,
	locked: false,
	created_at: '2024-01-01T00:00:00Z',
	updated_at: '2024-01-01T00:00:00Z',
	...overrides,
});

// The signed-in user in these tests; the store is stamped as theirs unless a
// test re-stamps it to prove the ownership guard bites.
const OWNER = 7;

beforeEach(async () => {
	await deleteOfflineDB();
	const db = await openOfflineDB();
	await setOfflineOwner(db, OWNER);
	db.close();
});

describe('markNoteDeletedOffline', () => {
	it('refuses a locked note without changing its cached state', async () => {
		await expect(markNoteDeletedOffline(OWNER, serverNote({ locked: true })))
			.rejects.toThrow(/unlock/i);
		const db = await openOfflineDB();
		expect(await getNote(db, 10)).toBeNull();
		db.close();
	});

	it('flags an already-cached server note for delete replay', async () => {
		const db = await openOfflineDB();
		await upsertNote(db, {
			id: 10, title: 'Cached', body: 'Body', starred: false, tags: [],
			server_updated_at: '2024-01-01T00:00:00Z', local_updated_at: '2024-01-01T00:00:00Z',
			is_dirty: false, is_new: false,
		});
		db.close();

		await markNoteDeletedOffline(OWNER, serverNote());

		const check = await openOfflineDB();
		const cached = await getNote(check, 10);
		check.close();
		expect(cached?.deleted_offline).toBe(true);
		// is_dirty tracks content edits only — a delete is not a content edit
		expect(cached?.is_dirty).toBe(false);
		expect(cached?.title).toBe('Cached'); // existing cache entry preserved
	});

	it('creates a cache entry for an uncached note so the delete still replays', async () => {
		await markNoteDeletedOffline(OWNER, serverNote({ id: 11, title: 'Uncached' }));

		const db = await openOfflineDB();
		const cached = await getNote(db, 11);
		db.close();
		expect(cached?.deleted_offline).toBe(true);
		expect(cached?.is_dirty).toBe(false);
	});

	it('discards an offline-created note entirely (nothing to replay)', async () => {
		const db = await openOfflineDB();
		await upsertNote(db, {
			id: -99, title: 'Temp', body: '', starred: false, tags: [],
			server_updated_at: '2024-01-01T00:00:00Z', local_updated_at: '2024-01-01T00:00:00Z',
			is_dirty: true, is_new: true,
		});
		db.close();

		await markNoteDeletedOffline(OWNER, serverNote({ id: -99 }));

		const check = await openOfflineDB();
		expect(await getNote(check, -99)).toBeNull();
		check.close();
	});
});

describe('markNoteArchivedOffline', () => {
	it('refuses a locked note without queueing an archive', async () => {
		await expect(markNoteArchivedOffline(OWNER, serverNote({ locked: true })))
			.rejects.toThrow(/unlock/i);
		const db = await openOfflineDB();
		expect(await getNote(db, 10)).toBeNull();
		db.close();
	});

	it('flags a server note for archive replay, keeping local edits', async () => {
		const db = await openOfflineDB();
		await upsertNote(db, {
			id: 10, title: 'Edited offline', body: 'New body', starred: false, tags: [],
			server_updated_at: '2024-01-01T00:00:00Z', local_updated_at: '2024-01-02T00:00:00Z',
			is_dirty: true, is_new: false,
		});
		db.close();

		await markNoteArchivedOffline(OWNER, serverNote());

		const check = await openOfflineDB();
		const cached = await getNote(check, 10);
		check.close();
		expect(cached?.archived_offline).toBe(true);
		expect(cached?.title).toBe('Edited offline');
		// The pre-existing content edit stays dirty so replay pushes it
		expect(cached?.is_dirty).toBe(true);
	});

	it('an archive with no content edits stays clean so replay skips the content push', async () => {
		await markNoteArchivedOffline(OWNER, serverNote({ id: 12 }));

		const check = await openOfflineDB();
		const cached = await getNote(check, 12);
		check.close();
		expect(cached?.archived_offline).toBe(true);
		expect(cached?.is_dirty).toBe(false);
	});

	it('keeps is_new on an offline-created note so sync creates it before archiving', async () => {
		const db = await openOfflineDB();
		await upsertNote(db, {
			id: -50, title: 'Temp', body: 'B', starred: false, tags: [],
			server_updated_at: '2024-01-01T00:00:00Z', local_updated_at: '2024-01-01T00:00:00Z',
			is_dirty: true, is_new: true,
		});
		db.close();

		await markNoteArchivedOffline(OWNER, serverNote({ id: -50 }));

		const check = await openOfflineDB();
		const cached = await getNote(check, -50);
		check.close();
		expect(cached?.archived_offline).toBe(true);
		expect(cached?.is_new).toBe(true);
	});
});

describe('markNoteFlagsOffline', () => {
	it('records the desired flag state and marks flags_dirty, preserving content state', async () => {
		const db = await openOfflineDB();
		await upsertNote(db, {
			id: 10, title: 'T', body: 'B', starred: false, locked: true, tags: [],
			server_updated_at: '2024-01-01T00:00:00Z', local_updated_at: '2024-01-01T00:00:00Z',
			is_dirty: false, is_new: false,
		});
		db.close();

		await markNoteFlagsOffline(OWNER, serverNote({ id: 10, locked: false, starred: true }), 'locked');
		await markNoteFlagsOffline(OWNER, serverNote({ id: 10, locked: false, starred: true }), 'starred');

		const check = await openOfflineDB();
		const cached = await getNote(check, 10);
		check.close();
		expect(cached?.locked).toBe(false);
		expect(cached?.starred).toBe(true);
		expect(cached?.flags_dirty).toBe(true);
		expect(cached?.flags_toggled).toEqual({ locked: true, starred: true });
		expect(cached?.is_dirty).toBe(false); // content untouched
		expect(cached?.title).toBe('T');
	});

	it('puts a note starred offline at the end of the starred list', async () => {
		const db = await openOfflineDB();
		for (const [id, starred, star_order] of [[10, false, 0], [11, true, 4], [12, true, 2]] as const) {
			await upsertNote(db, {
				id, title: 'T', body: 'B', starred, star_order, tags: [],
				server_updated_at: '2024-01-01T00:00:00Z', local_updated_at: '2024-01-01T00:00:00Z',
				is_dirty: false, is_new: false,
			});
		}

		await markNoteFlagsOffline(OWNER, serverNote({ id: 10, starred: true, star_order: 0 }), 'starred');
		expect((await getNote(db, 10))?.star_order).toBe(5);

		// Locking it afterwards must not move it.
		await markNoteFlagsOffline(OWNER, serverNote({ id: 10, starred: true, star_order: 0, locked: true }), 'locked');
		expect((await getNote(db, 10))?.star_order).toBe(5);

		await markNoteFlagsOffline(OWNER, serverNote({ id: 10, starred: false, star_order: 5 }), 'starred');
		expect((await getNote(db, 10))?.star_order).toBe(0);
		db.close();
	});

	it('creates a cache entry for an uncached note so the toggle still syncs', async () => {
		await markNoteFlagsOffline(OWNER, serverNote({ id: 21, locked: false }), 'locked');

		const check = await openOfflineDB();
		const cached = await getNote(check, 21);
		check.close();
		expect(cached?.flags_dirty).toBe(true);
		expect(cached?.locked).toBe(false);
	});
});

describe('ownership guard', () => {
	async function stampOtherOwner() {
		const db = await openOfflineDB();
		await setOfflineOwner(db, OWNER + 1);
		await upsertNote(db, {
			id: 10, title: 'Theirs', body: 'Theirs', starred: false, tags: [],
			server_updated_at: '2024-01-01T00:00:00Z', local_updated_at: '2024-01-01T00:00:00Z',
			is_dirty: false, is_new: false,
		});
		db.close();
	}

	async function cached(id: number) {
		const db = await openOfflineDB();
		const note = await getNote(db, id);
		db.close();
		return note;
	}

	it('refuses a flag toggle into another user\'s store, writing nothing', async () => {
		await stampOtherOwner();

		await expect(markNoteFlagsOffline(OWNER, serverNote({ starred: true }), 'starred'))
			.rejects.toBeInstanceOf(OfflineOwnershipError);

		expect((await cached(10))?.flags_dirty).toBeUndefined();
	});

	it('refuses an archive into another user\'s store, writing nothing', async () => {
		await stampOtherOwner();

		await expect(markNoteArchivedOffline(OWNER, serverNote()))
			.rejects.toBeInstanceOf(OfflineOwnershipError);

		expect((await cached(10))?.archived_offline).toBeUndefined();
	});

	it('refuses a delete into another user\'s store, leaving the entry alone', async () => {
		await stampOtherOwner();

		await expect(markNoteDeletedOffline(OWNER, serverNote()))
			.rejects.toBeInstanceOf(OfflineOwnershipError);

		expect((await cached(10))?.deleted_offline).toBeUndefined();
	});
});
