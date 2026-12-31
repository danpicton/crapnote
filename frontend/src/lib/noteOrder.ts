/**
 * Ordering for the notes lists.
 *
 * The main list is in order of last touch and nothing overrides that. The
 * Starred list is the user's own: they arrange it by hand (`star_order`,
 * ascending from 1, persisted server-side) and a newly starred note joins the
 * end. An unstarred note always carries `star_order === 0`.
 */

export interface OrderableNote {
	starred: boolean;
	star_order?: number;
}

function newestFirst<T>(a: T, b: T, updatedAt: (n: T) => string): number {
	return new Date(updatedAt(b)).getTime() - new Date(updatedAt(a)).getTime();
}

/** 0 or missing means "position not known yet", which belongs at the end. */
function position(n: OrderableNote): number {
	return n.star_order || Number.MAX_SAFE_INTEGER;
}

/**
 * Sorts a copy of the list, latest edit first. `updatedAt` pulls the timestamp
 * out, because the cached and server shapes name that field differently.
 */
export function sortByRecency<T>(list: T[], updatedAt: (n: T) => string): T[] {
	return [...list].sort((a, b) => newestFirst(a, b, updatedAt));
}

/** Sorts a copy of the Starred list into the order the user gave it. */
export function sortByStarOrder<T extends OrderableNote>(
	list: T[],
	updatedAt: (n: T) => string
): T[] {
	return [...list].sort((a, b) => position(a) - position(b) || newestFirst(a, b, updatedAt));
}

/**
 * Moves the item at `from` to index `to` within a copy of the array.
 * Out-of-range indices leave the array untouched.
 */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
	if (from === to) return list;
	if (from < 0 || from >= list.length || to < 0 || to >= list.length) return list;
	const out = [...list];
	const [moved] = out.splice(from, 1);
	out.splice(to, 0, moved);
	return out;
}

/**
 * Moves a note within the Starred list and renumbers it, so the local array
 * matches what the server is about to be told.
 */
export function reorderStarred<T extends OrderableNote>(list: T[], from: number, to: number): T[] {
	const moved = moveItem(list, from, to);
	if (moved === list) return list;
	return moved.map((n, i) => ({ ...n, star_order: i + 1 }));
}

/**
 * The position a newly starred note takes: after every other starred note.
 * Mirrors the server's `MAX(star_order) + 1`, for starring while offline.
 */
export function nextStarOrder(list: OrderableNote[]): number {
	return Math.max(0, ...list.filter((n) => n.starred).map((n) => n.star_order ?? 0)) + 1;
}
