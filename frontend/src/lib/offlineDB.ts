export interface CachedNote {
	id: number;                 // server ID, or negative temp ID for offline-created notes
	title: string;
	body: string;
	starred: boolean;
	locked?: boolean;           // absent on records cached before locking shipped
	star_order?: number;        // position in the Starred list, from 1; 0 or absent when unstarred
	tags: Array<{ id: number; name: string }>;  // cached for offline tag-filtering
	server_updated_at: string;  // server's updated_at when we last fetched — used for conflict detection
	local_updated_at: string;   // ISO string of last local modification
	is_dirty: boolean;          // has unsynced local CONTENT changes (title/body)
	is_new: boolean;            // created offline; no server ID yet
	deleted_offline?: boolean;  // deleted while offline; replay DELETE on sync
	archived_offline?: boolean; // archived while offline; replay archive on sync
	/** starred/locked were toggled offline: the cached values are the
	 * user's DESIRED state. Sync reconciles by comparing with the server and
	 * calling the toggle endpoints only where they differ — never by
	 * replaying toggles blind, which could double-flip. */
	flags_dirty?: boolean;
	/** Which flags the user actually toggled offline. Sync only reconciles
	 * these: a stale cached value for a flag the user never touched must not
	 * overwrite state set from another device (in particular, never strip a
	 * lock the user didn't explicitly remove). Absent on legacy entries —
	 * treated as all-toggled. */
	flags_toggled?: { starred?: boolean; locked?: boolean };
}

/**
 * The per-note flags that must travel together whenever a cached note is
 * rebuilt — they are all server-owned, and a record carrying some of them from
 * the server and the rest from a stale local copy is incoherent.
 */
export interface NoteFlags {
	starred: boolean;
	locked: boolean;
	star_order: number;
}

/**
 * Pull the flag set off `source`, filling anything it omits from `fallback`.
 *
 * Several places rebuild a CachedNote — the sync reconcilers, the conflict
 * path, the offline action queue, the list merge. Each used to spell these
 * fields out by hand, and twice now a newly added field was
 * fixed in some of those literals and silently dropped by the others. Adding a
 * field here reaches every rebuild at once.
 *
 * Coalescing is `??`, never `||`: a deliberate `false` or `0` must survive
 * rather than fall through to the fallback.
 */
export function noteFlags(
	source: Partial<NoteFlags> | null | undefined,
	fallback?: Partial<NoteFlags> | null
): NoteFlags {
	const from = source ?? {};
	// Callers routinely pass a lookup that may have missed (getNote returns
	// null for an uncached note), so absorb that here rather than making every
	// call site guard.
	const or = fallback ?? {};
	return {
		starred: from.starred ?? or.starred ?? false,
		locked: from.locked ?? or.locked ?? false,
		star_order: from.star_order ?? or.star_order ?? 0,
	};
}

const DB_NAME = 'crapnote-notes-v2';
const DB_VERSION = 3;
const STORE = 'notes';
// Key/value store holding the id of the user the cached notes belong to.
// The store is shared per-browser, so every read-for-display and every sync
// push must be checked against it — otherwise user A's offline edits would
// sync into user B's account on a shared machine.
const META_STORE = 'meta';
const OWNER_KEY = 'owner';

/** What a note looked like in a version-2 store, when notes could be pinned. */
type PinnedEraNote = Omit<CachedNote, 'flags_toggled'> & {
	pinned?: boolean;
	pin_order?: number;
	flags_toggled?: { starred?: boolean; pinned?: boolean; locked?: boolean };
};

/**
 * The device-side half of server migration 017: pinned notes become starred,
 * and the starred list is numbered with the pinned ones first. A pin or unpin
 * still waiting to sync is carried over as a star, so it isn't lost.
 *
 * Runs inside the version-change transaction: it either all applies or the
 * store stays as it was, unsynced writing included.
 */
function turnPinsIntoStars(store: IDBObjectStore): void {
	const req = store.getAll();
	req.onsuccess = () => {
		const notes = req.result as PinnedEraNote[];
		const byStarredListOrder = notes
			.filter((n) => n.starred || n.pinned)
			.sort(
				(a, b) =>
					Number(b.pinned ?? false) - Number(a.pinned ?? false) ||
					(a.pin_order ?? 0) - (b.pin_order ?? 0) ||
					new Date(b.local_updated_at).getTime() - new Date(a.local_updated_at).getTime()
			);
		const positions = new Map(byStarredListOrder.map((n, i) => [n.id, i + 1]));
		for (const { pinned, flags_toggled, ...note } of notes) {
			delete note.pin_order;
			const { pinned: pinToggled, ...toggled } = flags_toggled ?? {};
			if (pinToggled) toggled.starred = true;
			store.put({
				...note,
				starred: note.starred || (pinned ?? false),
				star_order: positions.get(note.id) ?? 0,
				...(flags_toggled ? { flags_toggled: toggled } : {}),
			} satisfies CachedNote);
		}
	};
}

export function openOfflineDB(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const req = indexedDB.open(DB_NAME, DB_VERSION);
		req.onupgradeneeded = (e) => {
			const db = req.result;
			if (!db.objectStoreNames.contains(STORE)) {
				db.createObjectStore(STORE, { keyPath: 'id' });
			} else if (e.oldVersion < 3 && req.transaction) {
				turnPinsIntoStars(req.transaction.objectStore(STORE));
			}
			if (!db.objectStoreNames.contains(META_STORE)) {
				db.createObjectStore(META_STORE, { keyPath: 'key' });
			}
		};
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
}

/** Deletes the entire offline database (used at logout). */
export function deleteOfflineDB(): Promise<void> {
	return new Promise((resolve, reject) => {
		const req = indexedDB.deleteDatabase(DB_NAME);
		req.onsuccess = () => resolve();
		// Blocked means another open connection delays the delete — it still
		// completes once that connection closes, so don't fail the logout.
		req.onblocked = () => resolve();
		req.onerror = () => reject(req.error);
	});
}

/** Returns the user id the offline store belongs to, or null if unset. */
export function getOfflineOwner(db: IDBDatabase): Promise<number | null> {
	return new Promise((resolve, reject) => {
		const tx = db.transaction(META_STORE, 'readonly');
		const req = tx.objectStore(META_STORE).get(OWNER_KEY);
		req.onsuccess = () => {
			const row = req.result as { key: string; userId: number } | undefined;
			resolve(typeof row?.userId === 'number' ? row.userId : null);
		};
		req.onerror = () => reject(req.error);
	});
}

/** Records which user the offline store belongs to. */
export function setOfflineOwner(db: IDBDatabase, userId: number): Promise<void> {
	return new Promise((resolve, reject) => {
		const tx = db.transaction(META_STORE, 'readwrite');
		tx.objectStore(META_STORE).put({ key: OWNER_KEY, userId });
		tx.oncomplete = () => resolve();
		tx.onerror = () => reject(tx.error);
	});
}

/** Removes every cached note (owner metadata is left as-is). */
export function clearAllNotes(db: IDBDatabase): Promise<void> {
	return new Promise((resolve, reject) => {
		const tx = db.transaction(STORE, 'readwrite');
		tx.objectStore(STORE).clear();
		tx.oncomplete = () => resolve();
		tx.onerror = () => reject(tx.error);
	});
}

export function upsertNote(db: IDBDatabase, note: CachedNote): Promise<void> {
	return new Promise((resolve, reject) => {
		const tx = db.transaction(STORE, 'readwrite');
		tx.objectStore(STORE).put(note);
		tx.oncomplete = () => resolve();
		tx.onerror = () => reject(tx.error);
	});
}

/** Read/modify/write in ONE transaction. Separate getNote/upsertNote calls lose
 * edits when body autosave and title blur overlap, even on separate connections.
 * The callback must be synchronous; null means leave the record untouched.
 */
export function updateCachedNote(
	db: IDBDatabase,
	id: number,
	update: (current: CachedNote | null) => CachedNote | null,
): Promise<void> {
	return new Promise((resolve, reject) => {
		const tx = db.transaction(STORE, 'readwrite');
		const store = tx.objectStore(STORE);
		const req = store.get(id);
		req.onsuccess = () => {
			try {
				const next = update((req.result as CachedNote) ?? null);
				if (next) store.put(next);
			} catch (err) {
				tx.abort();
				reject(err);
			}
		};
		tx.oncomplete = () => resolve();
		tx.onabort = () => reject(tx.error ?? new Error('Cache update aborted'));
		tx.onerror = () => reject(tx.error);
	});
}

/**
 * Records a hand-set Starred order on the cached notes, so the list looks the
 * same offline. Only positions change: unsynced writing on a note survives.
 * IDs that aren't cached are skipped.
 */
export function setStarOrder(db: IDBDatabase, ids: number[]): Promise<void> {
	return new Promise((resolve, reject) => {
		const tx = db.transaction(STORE, 'readwrite');
		const store = tx.objectStore(STORE);
		ids.forEach((id, i) => {
			const req = store.get(id);
			req.onsuccess = () => {
				if (req.result) store.put({ ...(req.result as CachedNote), star_order: i + 1 });
			};
		});
		tx.oncomplete = () => resolve();
		tx.onerror = () => reject(tx.error);
	});
}

export function getNote(db: IDBDatabase, id: number): Promise<CachedNote | null> {
	return new Promise((resolve, reject) => {
		const tx = db.transaction(STORE, 'readonly');
		const req = tx.objectStore(STORE).get(id);
		req.onsuccess = () => resolve((req.result as CachedNote) ?? null);
		req.onerror = () => reject(req.error);
	});
}

export function getAllNotes(db: IDBDatabase): Promise<CachedNote[]> {
	return new Promise((resolve, reject) => {
		const tx = db.transaction(STORE, 'readonly');
		const req = tx.objectStore(STORE).getAll();
		req.onsuccess = () => resolve(req.result as CachedNote[]);
		req.onerror = () => reject(req.error);
	});
}

/** Notes with anything left to push: content edits, flag toggles, or a
 * queued delete/archive replay. */
export function getDirtyNotes(db: IDBDatabase): Promise<CachedNote[]> {
	return getAllNotes(db).then(
		(notes) => notes.filter((n) => n.is_dirty || n.flags_dirty || n.deleted_offline || n.archived_offline)
	);
}

export function deleteNote(db: IDBDatabase, id: number): Promise<void> {
	return new Promise((resolve, reject) => {
		const tx = db.transaction(STORE, 'readwrite');
		tx.objectStore(STORE).delete(id);
		tx.oncomplete = () => resolve();
		tx.onerror = () => reject(tx.error);
	});
}
