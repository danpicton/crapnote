import { getAllNotes, getNote, upsertNote, deleteNote, noteFlags } from '$lib/offlineDB';
import { requireOwnedOfflineDB } from '$lib/localData';
import type { CachedNote } from '$lib/offlineDB';
import type { Note } from '$lib/api';
import { LOCKED_ACTION_MESSAGE } from '$lib/noteActions';
import { nextStarOrder } from '$lib/noteOrder';

/**
 * Optimistic offline note actions. When a delete/archive can't reach the
 * server, the action is recorded on the note's IndexedDB entry
 * (`deleted_offline` / `archived_offline` + `is_dirty`) so the UI can apply
 * it immediately and `syncOfflineChanges` replays it against the API on
 * reconnect.
 *
 * Every entry point takes the acting user's id and writes through
 * `requireOwnedOfflineDB`: the store is shared per-browser and
 * `ensureOfflineOwner` swallows its own failures, so a store still stamped
 * with another account must reject the write rather than absorb it. A refusal
 * throws `OfflineOwnershipError` for the caller to surface — see #107.
 */

function cachedFromNote(note: Note, tags: Array<{ id: number; name: string }>): CachedNote {
	return {
		id: note.id,
		title: note.title,
		body: note.body,
		...noteFlags(note),
		tags,
		server_updated_at: note.updated_at,
		local_updated_at: new Date().toISOString(),
		// Mirrors the in-memory note as-is: no content edit has happened, so
		// the sync replay knows it may skip the title/body push entirely.
		is_dirty: false,
		is_new: note.id < 0,
	};
}

/**
 * Queue a delete for replay. A note created offline that never reached the
 * server (negative temp id / is_new) is simply discarded — there is nothing
 * to replay.
 */
export async function markNoteDeletedOffline(
	userId: number | null,
	note: Note,
	tags: Array<{ id: number; name: string }> = []
): Promise<void> {
	if (note.locked) throw new Error(LOCKED_ACTION_MESSAGE);
	const db = await requireOwnedOfflineDB(userId);
	try {
		const existing = await getNote(db, note.id);
		if (existing?.is_new || note.id < 0) {
			await deleteNote(db, note.id);
			return;
		}
		// is_dirty is left as-is: it tracks content edits only, and a delete
		// doesn't need (or want) a title/body push during replay.
		await upsertNote(db, {
			...(existing ?? cachedFromNote(note, tags)),
			deleted_offline: true,
			local_updated_at: new Date().toISOString(),
		});
	} finally {
		db.close();
	}
}

/**
 * Record the user's desired starred/locked state after an offline
 * toggle. `note` carries the already-toggled values and `flag` names the
 * flag that was actually toggled — sync reconciles only explicitly-toggled
 * flags against the server (see offlineSync), so a stale cached value for
 * an untouched flag can never clobber state set from another device.
 */
export async function markNoteFlagsOffline(
	userId: number | null,
	note: Note,
	flag: 'starred' | 'locked',
	tags: Array<{ id: number; name: string }> = []
): Promise<void> {
	const db = await requireOwnedOfflineDB(userId);
	try {
		const existing = await getNote(db, note.id);
		// The caller's desired state wins; anything it leaves unset falls back
		// to what is already cached.
		const flags = noteFlags(note, existing);
		if (flag === 'starred') {
			// Online the server does this: a new star joins the end of the list.
			flags.star_order = note.starred ? nextStarOrder(await getAllNotes(db)) : 0;
		} else {
			flags.star_order = existing?.star_order ?? flags.star_order;
		}
		await upsertNote(db, {
			...(existing ?? cachedFromNote(note, tags)),
			...flags,
			flags_dirty: true,
			flags_toggled: { ...existing?.flags_toggled, [flag]: true },
			local_updated_at: new Date().toISOString(),
		});
	} finally {
		db.close();
	}
}

/** Queue an archive for replay. Offline-created notes keep their `is_new`
 * flag so sync knows to create them server-side before archiving. */
export async function markNoteArchivedOffline(
	userId: number | null,
	note: Note,
	tags: Array<{ id: number; name: string }> = []
): Promise<void> {
	if (note.locked) throw new Error(LOCKED_ACTION_MESSAGE);
	const db = await requireOwnedOfflineDB(userId);
	try {
		const existing = await getNote(db, note.id);
		// is_dirty is left as-is: an archive with no content edits must not
		// push the (possibly stale) cached title/body over newer server-side
		// edits during replay.
		await upsertNote(db, {
			...(existing ?? cachedFromNote(note, tags)),
			archived_offline: true,
			local_updated_at: new Date().toISOString(),
		});
	} finally {
		db.close();
	}
}
