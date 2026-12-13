import { describe, expect, test } from "bun:test";
import * as speech from "../speech";

const TODAY = "2026-12-14";

describe("spokenDay", () => {
	test("says the nearest days by name, and their date", () => {
		expect(speech.spokenDay("2026-12-14", TODAY)).toBe(
			"hoy lunes 14 de diciembre",
		);
		expect(speech.spokenDay("2026-12-15", TODAY)).toBe(
			"mañana martes 15 de diciembre",
		);
		expect(speech.spokenDay("2026-12-16", TODAY)).toBe(
			"pasado mañana miércoles 16 de diciembre",
		);
	});

	test("says the weekday and date further out", () => {
		expect(speech.spokenDay("2026-12-18", TODAY)).toBe(
			"el viernes 18 de diciembre",
		);
	});
});

describe("spokenTime", () => {
	test("drops leading zeros and empty minutes", () => {
		expect(speech.spokenTime("09:00")).toBe("9");
		expect(speech.spokenTime("09:30")).toBe("9:30");
		expect(speech.spokenTime("21:00")).toBe("21");
	});
});

describe("slots", () => {
	test("says there are none", () => {
		expect(speech.slots([], TODAY)).toBe(speech.NO_SLOTS);
	});

	test("reads the slots grouped by day", () => {
		expect(
			speech.slots(
				["2026-12-15T10:00", "2026-12-14T17:00", "2026-12-14T18:30"],
				TODAY,
			),
		).toBe(
			"Elvis tiene 3 citas libres. Hoy lunes 14 de diciembre a las 17 y 18:30. Mañana martes 15 de diciembre a las 10.",
		);
	});

	test("says a single slot in the singular", () => {
		expect(speech.slots(["2026-12-18T09:30"], TODAY)).toBe(
			"Elvis tiene una cita libre. El viernes 18 de diciembre a las 9:30.",
		);
	});

	test("only counts the slots past the ones it reads", () => {
		const startTimes = Array.from(
			{ length: speech.MAX_SPOKEN_SLOTS + 2 },
			(_, index) => `2026-12-14T${String(10 + index).padStart(2, "0")}:00`,
		);

		expect(speech.slots(startTimes, TODAY)).toBe(
			"Elvis tiene 8 citas libres. Hoy lunes 14 de diciembre a las 10, 11, 12, 13, 14 y 15. Y 2 más.",
		);
	});
});

describe("reminders", () => {
	test("says there are none", () => {
		expect(speech.reminders([], TODAY)).toBe("No tienes ningún aviso.");
	});

	test("reads named ranges by name and the rest as hours", () => {
		expect(
			speech.reminders(
				[
					{ day: "2026-12-15", from: "09:00", to: "14:00" },
					{ day: "2026-12-18", from: "14:00", to: "21:00" },
					{ day: "2026-12-19", from: "00:00", to: "24:00" },
					{ day: "2026-12-20", from: "10:00", to: "12:30" },
				],
				TODAY,
			),
		).toBe(
			"Tienes 4 avisos: mañana martes 15 de diciembre por la mañana, el viernes 18 de diciembre por la tarde, el sábado 19 de diciembre todo el día y el domingo 20 de diciembre de 10 a 12:30.",
		);
	});

	test("says a single reminder in the singular", () => {
		expect(
			speech.reminders(
				[{ day: "2026-12-14", from: "14:00", to: "21:00" }],
				TODAY,
			),
		).toBe("Tienes un aviso: hoy lunes 14 de diciembre por la tarde.");
	});
});

describe("added", () => {
	const reminder = { day: "2026-12-15", from: "14:00", to: "21:00" };

	test("confirms the reminder", () => {
		expect(speech.added(reminder, TODAY, 0)).toBe(
			"Hecho. Te aviso por Telegram si sale una cita mañana martes 15 de diciembre por la tarde.",
		);
	});

	test("mentions the slots that already match", () => {
		expect(speech.added(reminder, TODAY, 2)).toBe(
			"Hecho. Te aviso por Telegram si sale una cita mañana martes 15 de diciembre por la tarde. Ahora mismo ya hay 2 citas libres: te las acabo de mandar por Telegram.",
		);
		expect(speech.added(reminder, TODAY, 1)).toEndWith(
			"ya hay una cita libre: te la acabo de mandar por Telegram.",
		);
	});
});
