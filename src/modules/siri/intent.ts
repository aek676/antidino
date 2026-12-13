import { NAMED_RANGES, type ReminderModel } from "@/modules/reminders";

type Range = Pick<ReminderModel["reminderRange"], "from" | "to">;

export type Intent =
	| "greet"
	| "end"
	| "cancel"
	| "remind"
	| "reminders"
	| "book"
	| "slots";

const [MORNING, AFTERNOON, WHOLE_DAY] = NAMED_RANGES.map(
	({ from, to }): Range => ({ from, to }),
) as [Range, Range, Range];

const NUMBERS: Record<string, number> = {
	una: 1,
	uno: 1,
	dos: 2,
	tres: 3,
	cuatro: 4,
	cinco: 5,
	seis: 6,
	siete: 7,
	ocho: 8,
	nueve: 9,
	diez: 10,
	once: 11,
	doce: 12,
	trece: 13,
	catorce: 14,
	quince: 15,
	dieciseis: 16,
	diecisiete: 17,
	dieciocho: 18,
	diecinueve: 19,
	veinte: 20,
	veintiuno: 21,
	veintiuna: 21,
	veintidos: 22,
	veintitres: 23,
	veinticuatro: 24,
	veinticinco: 25,
	veintiseis: 26,
	veintisiete: 27,
	veintiocho: 28,
	veintinueve: 29,
	"treinta y uno": 31,
	"treinta y una": 31,
	treinta: 30,
};

const NUMBER_WORDS = new RegExp(
	`\\b(${Object.keys(NUMBERS).join("|")})\\b`,
	"g",
);

const MONTHS = [
	"enero",
	"febrero",
	"marzo",
	"abril",
	"mayo",
	"junio",
	"julio",
	"agosto",
	"septiembre",
	"octubre",
	"noviembre",
	"diciembre",
];

const NUMBERED_DAY = new RegExp(
	`\\b(?:el|dia) (\\d{1,2})(?: de (${MONTHS.join("|")}))?\\b|\\b(\\d{1,2}) de (${MONTHS.join("|")})\\b|^(\\d{1,2})$`,
);

const WEEKDAYS = [
	"lunes",
	"martes",
	"miercoles",
	"jueves",
	"viernes",
	"sabado",
	"domingo",
];

export const normalize = (text: string): string =>
	text
		.normalize("NFD")
		.replace(/\p{Diacritic}/gu, "")
		.toLowerCase()
		.replace(/[^\w:\s]/g, " ")
		.replace(/\s+/g, " ")
		.trim()
		.replace(NUMBER_WORDS, (word) => String(NUMBERS[word]));

const has = (text: string, pattern: RegExp) => pattern.test(text);

const LIST_REMINDERS =
	/\b(avisos|recordatorios|alertas)\b|\b(mis?|tus?|algun|ningun|cuantos|que|cual) (aviso|recordatorio|alerta)\b|\b(aviso|recordatorio|alerta) tengo\b|\btengo (un |algun )?(aviso|recordatorio|alerta)\b/;

const CREATE_REMINDER =
	/\b(avisame|avisa|avisarme|recuerdame|crea|crear|creame|(un|otro|nuevo) (aviso|recordatorio|alerta)|aviso (para|el|de)|anade|anadir)\b/;

export const parseIntent = (text: string): Intent | null => {
	if (text === "") return "greet";
	if (has(text, /\b(ayuda|que puedes hacer|opciones|hola)\b/)) return "greet";
	if (has(text, /\b(cancela|cancelar|olvidalo|dejalo)\b/)) return "cancel";
	if (
		has(
			text,
			/^(no|no gracias|gracias|vale gracias|ninguna)$|\b(nada|adios|salir|terminar|eso es todo|ya esta)\b/,
		)
	)
		return "end";
	if (has(text, LIST_REMINDERS)) return "reminders";
	if (has(text, CREATE_REMINDER)) return "remind";
	if (
		has(
			text,
			/\b(reserva\w*|proxima|primera|coger|cogeme|pillar|pillame|pide|pideme|apuntame|(quiero|necesito|pedir) (1 )?cita)\b|^(1|otra) cita$/,
		)
	)
		return "book";
	if (has(text, /\b(citas?|huecos?|libres?|disponibles?|ver|horas?|agenda)\b/))
		return "slots";
	return null;
};

const MORNING_PHRASE = /\b(por|de|en) la manana\b/;
const AFTERNOON_PHRASE = /\b((por|de|en) la )?tarde\b/;
const WHOLE_DAY_PHRASE =
	/\b(todo el dia|dia entero|cualquier hora|me da igual)\b/;
const HOURS =
	/\b(?:de|desde|entre)(?: las?)? (\d{1,2})(?::(\d{2}))? (?:a|y|hasta)(?: las?)? (\d{1,2})(?::(\d{2}))?/;

const time = (hour: number, minute: number | string = 0) =>
	`${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;

const parseHours = (text: string): Range | null => {
	const match = text.match(HOURS);
	if (!match) return null;
	const [, fromHour = "", fromMinute, toHour = "", toMinute] = match;
	let from = Number(fromHour);
	let to = Number(toHour);
	if (from < 9) from += 12;
	if (to <= from) to += 12;
	if (to > 24 || from >= to) return null;
	return { from: time(from, fromMinute), to: time(to, toMinute) };
};

export const parseRange = (text: string, bare = false): Range | null => {
	if (has(text, WHOLE_DAY_PHRASE)) return WHOLE_DAY;
	const hours = parseHours(text);
	if (hours) return hours;
	if (has(text, MORNING_PHRASE)) return MORNING;
	if (has(text, AFTERNOON_PHRASE)) return AFTERNOON;
	if (bare && has(text, /^(la )?manana$/)) return MORNING;
	return null;
};

const withoutRange = (text: string) =>
	text
		.replace(WHOLE_DAY_PHRASE, " ")
		.replace(HOURS, " ")
		.replace(MORNING_PHRASE, " ")
		.replace(AFTERNOON_PHRASE, " ");

const plainDate = (year: number, month: number, day: number) => {
	try {
		return Temporal.PlainDate.from(
			{ year, month, day },
			{ overflow: "reject" },
		);
	} catch {
		return null;
	}
};

export const parseDay = (text: string, today: string): string | null => {
	const start = Temporal.PlainDate.from(today);
	const rest = withoutRange(text);

	if (has(rest, /\bpasado manana\b/)) return start.add({ days: 2 }).toString();
	if (has(rest, /\bhoy\b/)) return start.toString();
	if (has(rest, /\bmanana\b/)) return start.add({ days: 1 }).toString();

	const weekday = WEEKDAYS.findIndex((name) =>
		has(rest, new RegExp(`\\b${name}\\b`)),
	);
	if (weekday >= 0) {
		const days = (weekday + 1 - start.dayOfWeek + 7) % 7 || 7;
		return start.add({ days }).toString();
	}

	const match = rest.replace(/\s+/g, " ").trim().match(NUMBERED_DAY);
	if (!match) return null;
	const [, afterEl, monthAfterEl, beforeMonth, month, alone] = match;
	const day = Number(afterEl ?? beforeMonth ?? alone);
	const monthName = monthAfterEl ?? month;
	const named = monthName ? MONTHS.indexOf(monthName) + 1 : null;

	if (named !== null) {
		const date = plainDate(start.year, named, day);
		if (date && Temporal.PlainDate.compare(date, start) >= 0)
			return date.toString();
		return plainDate(start.year + 1, named, day)?.toString() ?? null;
	}

	if (day >= start.day)
		return plainDate(start.year, start.month, day)?.toString() ?? null;
	const next = start.add({ months: 1 });
	return plainDate(next.year, next.month, day)?.toString() ?? null;
};

const TIME =
	/(?:\b(?:a )?las? (\d{1,2})(?::(\d{2}))?|\b(\d{1,2}):(\d{2}))(?: y (media|cuarto|\d{1,2}))?(?: de la (manana|tarde|noche))?\b/;

const EXTRA_MINUTES: Record<string, number> = { media: 30, cuarto: 15 };

export const parseTime = (text: string): string | null => {
	const match = text.match(TIME);
	if (!match) return null;
	const [
		,
		hourAfterLas,
		minuteAfterLas,
		hourOfClock,
		minuteOfClock,
		extra,
		part,
	] = match;
	let hour = Number(hourAfterLas ?? hourOfClock);
	const minute = Number(
		minuteAfterLas ??
			minuteOfClock ??
			(extra === undefined ? 0 : (EXTRA_MINUTES[extra] ?? extra)),
	);
	if (part === "tarde" || part === "noche") {
		if (hour < 12) hour += 12;
	} else if (part === undefined && hour < 9) hour += 12;
	if (hour > 23 || minute > 59) return null;
	return time(hour, minute);
};

export const parseSlot = (
	text: string,
	today: string,
): { day?: string; time?: string } | null => {
	const at = parseTime(text);
	const day = parseDay(text.replace(TIME, " "), today);
	if (day === null && at === null) return null;
	return { ...(day && { day }), ...(at && { time: at }) };
};
