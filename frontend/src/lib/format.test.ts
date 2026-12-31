import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { daysLeft, shortDate, shortDateTime } from './format';

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(new Date(2026, 5, 10, 12, 0));
});
afterEach(() => { vi.useRealTimers(); });

describe('shortDate', () => {
	it('leaves out the current year and gives any other', () => {
		expect(shortDate(new Date(2026, 0, 5).toISOString())).toBe('5 Jan');
		expect(shortDate(new Date(2024, 0, 5).toISOString())).toBe('5 Jan 2024');
	});

	it('adds the time when asked', () => {
		expect(shortDateTime(new Date(2026, 0, 5, 9, 4).toISOString())).toBe('5 Jan · 09:04');
	});
});

describe('daysLeft', () => {
	it.each([
		[150, '7 days left'],
		[24, '1 day left'],
		[3, 'less than a day left'],
		[-3, 'less than a day left'],
	])('puts %s hours from now as %s', (hours, expected) => {
		expect(daysLeft(new Date(Date.now() + hours * 3_600_000).toISOString())).toBe(expected);
	});
});
