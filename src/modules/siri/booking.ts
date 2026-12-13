export type Wanted = { day?: string; time?: string };

export const slotParts = (startsAt: string) => ({
	day: startsAt.slice(0, 10),
	time: startsAt.slice(11),
});

const minutesBetween = (a: string, b: string) =>
	Math.abs(
		Temporal.PlainDateTime.from(a)
			.until(Temporal.PlainDateTime.from(b))
			.total("minutes"),
	);

export const findSlot = (
	slots: string[],
	wanted: Wanted,
	today: string,
): { startsAt: string; exact: boolean } | null => {
	const sorted = slots.toSorted();
	const exact = sorted.find((startsAt) => {
		const { day, time } = slotParts(startsAt);
		return (wanted.day ?? day) === day && (wanted.time ?? time) === time;
	});
	if (exact !== undefined) return { startsAt: exact, exact: true };

	const target = `${wanted.day ?? today}T${wanted.time ?? "00:00"}`;
	const [nearest] = sorted.toSorted(
		(a, b) => minutesBetween(a, target) - minutesBetween(b, target),
	);
	return nearest === undefined ? null : { startsAt: nearest, exact: false };
};
