import { NAMED_RANGES, type ReminderModel } from "@/modules/reminders";

const LOCALE = "es-ES";

export const MAX_SPOKEN_SLOTS = 6;

const and = new Intl.ListFormat(LOCALE, { type: "conjunction" });

const capitalize = (text: string) =>
	text.charAt(0).toUpperCase() + text.slice(1);

const [MORNING, AFTERNOON, WHOLE_DAY] = NAMED_RANGES;

const SPOKEN_RANGES = [
	{ phrase: "todo el día", range: WHOLE_DAY },
	{ phrase: "por la tarde", range: AFTERNOON },
	{ phrase: "por la mañana", range: MORNING },
] as const;

const RELATIVE_DAYS = ["hoy", "mañana", "pasado mañana"];

export const spokenDay = (day: string, today: string): string => {
	const date = Temporal.PlainDate.from(day);
	const offset = Temporal.PlainDate.from(today).until(date, {
		largestUnit: "days",
	}).days;
	const long = date
		.toLocaleString(LOCALE, { weekday: "long", day: "numeric", month: "long" })
		.replace(",", "");
	return `${RELATIVE_DAYS[offset] ?? "el"} ${long}`;
};

export const spokenTime = (time: string): string => {
	const [hour = "", minute = ""] = time.split(":");
	return minute === "00" ? String(Number(hour)) : `${Number(hour)}:${minute}`;
};

const spokenRange = (range: Pick<ReminderModel["reminder"], "from" | "to">) =>
	SPOKEN_RANGES.find(
		(spoken) =>
			spoken.range.from === range.from && spoken.range.to === range.to,
	)?.phrase ?? `de ${spokenTime(range.from)} a ${spokenTime(range.to)}`;

export const spokenReminder = (
	reminder: ReminderModel["reminderRange"],
	today: string,
) => `${spokenDay(reminder.day, today)} ${spokenRange(reminder)}`;

const count = (n: number, one: string, many: string) =>
	n === 1 ? one : `${n} ${many}`;

export const NO_SLOTS = "Elvis no tiene ninguna cita libre ahora mismo.";

export const slots = (startTimes: string[], today: string): string => {
	if (startTimes.length === 0) return NO_SLOTS;

	const spoken = startTimes.toSorted().slice(0, MAX_SPOKEN_SLOTS);
	const days = Object.entries(
		Object.groupBy(spoken, (startsAt) => startsAt.slice(0, 10)),
	).map(
		([day, keys = []]) =>
			`${capitalize(spokenDay(day, today))} a las ${and.format(keys.map((key) => spokenTime(key.slice(11))))}.`,
	);
	const rest = startTimes.length - spoken.length;

	return [
		`Elvis tiene ${count(startTimes.length, "una cita libre", "citas libres")}.`,
		...days,
		...(rest > 0 ? [`Y ${rest} más.`] : []),
	].join(" ");
};

const spokenSlot = (startsAt: string, today: string) =>
	`${spokenDay(startsAt.slice(0, 10), today)} a las ${spokenTime(startsAt.slice(11))}`;

export const confirmBooking = (startsAt: string, today: string) => {
	const slot = spokenSlot(startsAt, today);
	const ofSlot = slot.startsWith("el ") ? `del ${slot.slice(3)}` : `de ${slot}`;
	return `¿Te abro Fresha para reservar la cita ${ofSlot}?`;
};

export const notFree = (
	wanted: { day?: string; time?: string },
	today: string,
): string => {
	const { day, time } = wanted;
	if (day === undefined)
		return `No hay ninguna cita libre a las ${spokenTime(time ?? "")}.`;
	const when = capitalize(spokenDay(day, today));
	return time === undefined
		? `${when} no hay citas libres.`
		: `${when} a las ${spokenTime(time)} no hay cita libre.`;
};

export const nearest = (startsAt: string, today: string) =>
	`La más cercana es ${spokenSlot(startsAt, today)}. ¿Te abro Fresha para reservarla?`;

export const OPENING = "Vale, te abro Fresha. Termina allí la reserva.";

export const NOT_BOOKED = "Vale, no la reservo.";

export const reminders = (
	list: ReminderModel["reminderRange"][],
	today: string,
): string =>
	list.length === 0
		? "No tienes ningún aviso."
		: `Tienes ${count(list.length, "un aviso", "avisos")}: ${and.format(list.map((reminder) => spokenReminder(reminder, today)))}.`;

export const added = (
	reminder: ReminderModel["reminderRange"],
	today: string,
	open: number,
): string =>
	[
		`Hecho. Te aviso por Telegram si sale una cita ${spokenReminder(reminder, today)}.`,
		...(open > 0
			? [
					`Ahora mismo ya hay ${count(open, "una cita libre", "citas libres")}: te ${open === 1 ? "la" : "las"} acabo de mandar por Telegram.`,
				]
			: []),
	].join(" ");

export const duplicate = (
	reminder: ReminderModel["reminderRange"],
	today: string,
) => `Ya tenías un aviso para ${spokenReminder(reminder, today)}.`;

export const limit = (max: number) =>
	`Ya tienes ${max} avisos. Quita alguno con /reminders en Telegram antes de crear otro.`;

export const tooFar = (daysAhead: number) =>
	`Solo puedo mirar la agenda de los próximos ${daysAhead} días.`;

export const GREETING =
	"¿Qué quieres hacer? Puedo decirte las citas libres, pedirte una cita, crear un aviso o leerte tus avisos.";

export const NOT_UNDERSTOOD = "No te he entendido. ¿Me lo repites?";

export const more = (text: string) => `${text} ¿Quieres algo más?`;

export const GOODBYE = "¡Hasta luego!";

export const ASK_DAY = "¿Para qué día?";

export const askRange = (day: string, today: string) =>
	`${capitalize(spokenDay(day, today))}, ¿por la mañana, por la tarde o todo el día?`;

export const REPEAT_DAY = `No he entendido el día. ${ASK_DAY}`;

export const repeatRange = (day: string, today: string) =>
	`No he entendido la hora. ${askRange(day, today)}`;

export const confirm = (
	reminder: ReminderModel["reminderRange"],
	today: string,
) => `¿Te aviso ${spokenReminder(reminder, today)}?`;

export const REPEAT_CONFIRM = "Dime sí o no.";

export const ASK_AGAIN = "Vale. ¿Para qué día y a qué hora?";

export const CANCELLED = "Vale, no creo el aviso.";

export const OUTDATED =
	"Hay una versión nueva de este atajo. Escribe /siri al bot para instalarla.";

export const UNLINKED =
	"Este atajo no está vinculado a tu Telegram. Escribe /siri al bot y vuelve a instalar el atajo con el código nuevo.";
