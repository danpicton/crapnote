import { describe, it, expect } from 'vitest';
import { sortByRecency, sortByStarOrder, moveItem, reorderStarred, nextStarOrder } from './noteOrder';

interface N {
	id: number;
	starred: boolean;
	star_order?: number;
	updated_at: string;
}

const at = (n: N) => n.updated_at;
const JAN = '2024-01-01T00:00:00Z';
const JUN = '2024-06-01T00:00:00Z';
const plain = (id: number, updated_at = JAN): N => ({ id, starred: false, star_order: 0, updated_at });
const starred = (id: number, star_order: number, updated_at = JAN): N => ({
	id,
	starred: true,
	star_order,
	updated_at,
});
const ids = (list: N[]) => list.map((n) => n.id);

describe('sortByRecency', () => {
	it('puts the latest edit first, whether or not a note is starred', () => {
		const list = [starred(1, 1, JAN), plain(2, JUN), starred(3, 2, '2024-03-01T00:00:00Z')];
		expect(ids(sortByRecency(list, at))).toEqual([2, 3, 1]);
	});

	it('leaves the input array alone', () => {
		const list = [plain(1, JAN), plain(2, JUN)];
		sortByRecency(list, at);
		expect(ids(list)).toEqual([1, 2]);
	});
});

describe('sortByStarOrder', () => {
	it('follows the hand-set order, not recency', () => {
		const list = [starred(1, 2, JUN), starred(2, 1, JAN)];
		expect(ids(sortByStarOrder(list, at))).toEqual([2, 1]);
	});

	it('settles a tie by recency', () => {
		// Two devices can each star a note offline and claim the same slot.
		const list = [starred(1, 4, JAN), starred(2, 4, JUN)];
		expect(ids(sortByStarOrder(list, at))).toEqual([2, 1]);
	});

	it('puts a starred note with no known position at the end', () => {
		const unknown: N = { id: 9, starred: true, updated_at: JUN };
		expect(ids(sortByStarOrder([unknown, starred(1, 1), { ...unknown, id: 8, star_order: 0 }], at))[0]).toBe(1);
	});
});

describe('moveItem', () => {
	it('moves an item down', () => {
		expect(moveItem(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
	});

	it('moves an item up', () => {
		expect(moveItem(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
	});

	it('returns the same array for a no-op or an out-of-range move', () => {
		const list = ['a', 'b'];
		expect(moveItem(list, 1, 1)).toBe(list);
		expect(moveItem(list, 5, 0)).toBe(list);
		expect(moveItem(list, 0, 9)).toBe(list);
	});
});

describe('reorderStarred', () => {
	it('moves the note and numbers the list from 1', () => {
		const out = reorderStarred([starred(1, 1), starred(2, 5), starred(3, 9)], 2, 0);
		expect(ids(out)).toEqual([3, 1, 2]);
		expect(out.map((n) => n.star_order)).toEqual([1, 2, 3]);
	});

	it('returns the original list when the move is a no-op', () => {
		const list = [starred(1, 1), starred(2, 2)];
		expect(reorderStarred(list, 1, 1)).toBe(list);
	});
});

describe('nextStarOrder', () => {
	it('is the slot after every starred note', () => {
		expect(nextStarOrder([starred(1, 1), starred(2, 7), plain(3)])).toBe(8);
	});

	it('is 1 when nothing is starred', () => {
		expect(nextStarOrder([plain(3)])).toBe(1);
	});

	it('ignores a leftover position on an unstarred note', () => {
		expect(nextStarOrder([starred(1, 1), { ...plain(9), star_order: 50 }])).toBe(2);
	});
});
