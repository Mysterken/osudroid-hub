type Dated = { name: string; year: number; startDate?: string; endDate?: string };

const DAY = /^\d{4}-\d{2}-\d{2}/;

/**
 * The day an event is ordered by: its end, else its start. One which only has a year counts as the
 * very beginning of it, so it comes after the dated events of that year.
 */
function eventDay({ year, startDate, endDate }: Dated): string {
	return [endDate, startDate].find((date) => date && DAY.test(date)) ?? `${year}-00-00`;
}

/** Newest first; the same day in name order. */
export function byNewestEvent(a: Dated, b: Dated): number {
	return eventDay(b).localeCompare(eventDay(a)) || a.name.localeCompare(b.name);
}
