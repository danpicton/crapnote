import { describe, it, expect } from 'vitest';
import 'fake-indexeddb/auto';
import { openOfflineDB, upsertNote, getNote, getAllNotes, getDirtyNotes, deleteNote, noteFlags, updateCachedNote, deleteOfflineDB, setStarOrder } from './offlineDB';

const makeNote = (overrides: Partial<Parameters<typeof upsertNote>[1]> = {}) => ({
	title: 'Test',
	body: 'Body',
	starred: false,
	tags: [] as Array<{ id: number; name: string }>,
	server_updated_at: '2024-01-01T00:00:00Z',
	local_updated_at: '2024-01-01T00:00:00Z',
	is_dirty: false,
	is_new: false,
	...overrides,
});

describe('offlineDB', () => {
	it('atomically merges overlapping body and title edits from separate connections', async () => {
		const db = await openOfflineDB();
		const other = await openOfflineDB();
		const base = { id: 101, ...makeNote({ star_order: 4, flags_dirty: true }) };
		await upsertNote(db, base);
		await Promise.all([
			updateCachedNote(db, 101, (current) => ({ ...current!, body: 'New body', is_dirty: true })),
			updateCachedNote(other, 101, (current) => ({ ...current!, title: 'New title', is_dirty: true })),
		]);
		expect(await getNote(db, 101)).toEqual({ ...base, title: 'New title', body: 'New body', is_dirty: true });
		await deleteNote(db, 101);
		db.close();
		other.close();
	});

	it('checks dirty state inside the write transaction before applying a server refresh', async () => {
		const db = await openOfflineDB();
		const base = { id: 102, ...makeNote() };
		await upsertNote(db, base);
		await Promise.all([
			updateCachedNote(db, 102, (current) => ({ ...current!, title: 'Local', is_dirty: true })),
			updateCachedNote(db, 102, (current) => current?.is_dirty ? null : { ...base, title: 'Stale server' }),
		]);
		expect((await getNote(db, 102))?.title).toBe('Local');
		await deleteNote(db, 102);
		db.close();
	});

	it('upserts a note and retrieves it by id', async () => {
		const db = await openOfflineDB();
		await upsertNote(db, { id: 1, ...makeNote({ title: 'Hello' }) });
		const note = await getNote(db, 1);
		expect(note).not.toBeNull();
		expect(note!.title).toBe('Hello');
		expect(note!.id).toBe(1);
		db.close();
	});

	it('stores and retrieves tags with a note', async () => {
		const db = await openOfflineDB();
		await upsertNote(db, { id: 2, ...makeNote({ tags: [{ id: 5, name: 'work' }] }) });
		const note = await getNote(db, 2);
		expect(note!.tags).toEqual([{ id: 5, name: 'work' }]);
		db.close();
	});

	it('returns null for a note that does not exist', async () => {
		const db = await openOfflineDB();
		const note = await getNote(db, 9999);
		expect(note).toBeNull();
		db.close();
	});

	it('getAllNotes returns all upserted notes', async () => {
		const db = await openOfflineDB();
		await upsertNote(db, { id: 10, ...makeNote({ title: 'A' }) });
		await upsertNote(db, { id: 11, ...makeNote({ title: 'B' }) });
		const notes = await getAllNotes(db);
		const ids = notes.map(n => n.id);
		expect(ids).toContain(10);
		expect(ids).toContain(11);
		db.close();
	});

	it('getDirtyNotes returns only notes with is_dirty=true', async () => {
		const db = await openOfflineDB();
		await upsertNote(db, { id: 20, ...makeNote({ is_dirty: false }) });
		await upsertNote(db, { id: 21, ...makeNote({ is_dirty: true, is_new: false }) });
		await upsertNote(db, { id: 22, ...makeNote({ is_dirty: true, is_new: true }) });
		const dirty = await getDirtyNotes(db);
		expect(dirty.map(n => n.id).sort()).toEqual([21, 22]);
		db.close();
	});

	it('upsert overwrites an existing note by id', async () => {
		const db = await openOfflineDB();
		await upsertNote(db, { id: 30, ...makeNote({ title: 'Original' }) });
		await upsertNote(db, { id: 30, ...makeNote({ title: 'Updated', is_dirty: true }) });
		const note = await getNote(db, 30);
		expect(note!.title).toBe('Updated');
		expect(note!.is_dirty).toBe(true);
		db.close();
	});

	it('setStarOrder numbers the cached notes in the order given', async () => {
		const db = await openOfflineDB();
		await upsertNote(db, { id: 50, ...makeNote({ starred: true, star_order: 1 }) });
		await upsertNote(db, { id: 51, ...makeNote({ starred: true, star_order: 2, body: 'Unsynced', is_dirty: true }) });

		// 999 is starred on the server but not cached here.
		await setStarOrder(db, [51, 999, 50]);

		expect(await getNote(db, 51)).toMatchObject({ star_order: 1, body: 'Unsynced', is_dirty: true });
		expect(await getNote(db, 50)).toMatchObject({ star_order: 3 });
		expect(await getNote(db, 999)).toBeNull();
		db.close();
	});

	it('deleteNote removes a note by id', async () => {
		const db = await openOfflineDB();
		await upsertNote(db, { id: 40, ...makeNote() });
		await deleteNote(db, 40);
		const note = await getNote(db, 40);
		expect(note).toBeNull();
		db.close();
	});
});

describe('upgrading a cache written while notes could be pinned', () => {
	/** Builds a version-2 store holding `notes`, as the previous release left it. */
	async function seedPinnedEraCache(notes: Array<Record<string, unknown>>) {
		await deleteOfflineDB();
		await new Promise<void>((resolve, reject) => {
			const req = indexedDB.open('crapnote-notes-v2', 2);
			req.onupgradeneeded = () => {
				req.result.createObjectStore('notes', { keyPath: 'id' });
				req.result.createObjectStore('meta', { keyPath: 'key' });
			};
			req.onsuccess = () => {
				const tx = req.result.transaction('notes', 'readwrite');
				for (const n of notes) tx.objectStore('notes').put(n);
				tx.oncomplete = () => {
					req.result.close();
					resolve();
				};
			};
			req.onerror = () => reject(req.error);
		});
	}
	const old = (id: number, over: Record<string, unknown>) => ({
		...makeNote(),
		id,
		pinned: false,
		pin_order: 0,
		...over,
	});

	it('turns pinned notes into starred ones, ahead of those already starred', async () => {
		await seedPinnedEraCache([
			old(1, {}),
			old(2, { starred: true, local_updated_at: '2024-01-02T00:00:00Z' }),
			old(3, { starred: true, local_updated_at: '2024-01-09T00:00:00Z' }),
			old(4, { pinned: true, pin_order: 1 }),
			old(5, { pinned: true, pin_order: -2 }),
		]);

		const db = await openOfflineDB();
		const notes = await getAllNotes(db);
		db.close();

		expect(notes.map((n) => [n.id, n.starred, n.star_order])).toEqual([
			[1, false, 0],
			[2, true, 4],
			[3, true, 3],
			[4, true, 2],
			[5, true, 1],
		]);
		expect(notes.some((n) => 'pinned' in n || 'pin_order' in n)).toBe(false);
	});

	it('syncs a pin made offline before the upgrade as a star', async () => {
		await seedPinnedEraCache([
			old(1, { pinned: true, flags_dirty: true, flags_toggled: { pinned: true, locked: true } }),
		]);

		const db = await openOfflineDB();
		const note = await getNote(db, 1);
		db.close();

		expect(note).toMatchObject({ starred: true, flags_dirty: true });
		expect(note!.flags_toggled).toEqual({ starred: true, locked: true });
	});

	it('keeps writing that has not synced yet', async () => {
		await seedPinnedEraCache([old(-7, { body: 'Written on the train', is_dirty: true, is_new: true })]);

		const db = await openOfflineDB();
		const note = await getNote(db, -7);
		db.close();

		expect(note).toMatchObject({ body: 'Written on the train', is_dirty: true, is_new: true });
	});
});

describe('noteFlags', () => {
	const full = { starred: true, locked: true, star_order: 3 };

	it('takes every field from the source', () => {
		expect(noteFlags(full)).toEqual(full);
	});

	it('falls back per field for whatever the source omits', () => {
		expect(noteFlags({ starred: true }, { locked: true, star_order: 9 })).toEqual({
			starred: true,
			locked: true,
			star_order: 9,
		});
	});

	it('keeps a deliberate false rather than reaching for the fallback', () => {
		// The bug this guards: a note explicitly unlocked offline must not have
		// a cached `locked: true` reinstated by the fallback.
		expect(noteFlags({ locked: false }, { locked: true }).locked).toBe(false);
		expect(noteFlags({ star_order: 0 }, { star_order: 5 }).star_order).toBe(0);
	});

	it('defaults to unset when neither side supplies a value', () => {
		expect(noteFlags({})).toEqual({ starred: false, locked: false, star_order: 0 });
		expect(noteFlags(null, null)).toEqual({ starred: false, locked: false, star_order: 0 });
	});
});
