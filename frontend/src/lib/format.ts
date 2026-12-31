/** "5 Jan", or "5 Jan 2024" when it isn't this year. */
export function shortDate(iso: string): string {
	const date = new Date(iso);
	return date.toLocaleDateString('en-GB', {
		day: 'numeric',
		month: 'short',
		year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
	});
}

/** "5 Jan · 09:04" */
export function shortDateTime(iso: string): string {
	const time = new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
	return `${shortDate(iso)} · ${time}`;
}

/** How long a trashed note has before it is deleted for good. */
export function daysLeft(iso: string): string {
	const days = (new Date(iso).getTime() - Date.now()) / 86_400_000;
	if (days < 1) return 'less than a day left';
	const whole = Math.ceil(days);
	return `${whole} ${whole === 1 ? 'day' : 'days'} left`;
}
