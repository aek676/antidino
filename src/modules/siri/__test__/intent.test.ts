import { describe, expect, test } from "bun:test";
import {
	type Intent,
	normalize,
	parseDay,
	parseIntent,
	parseRange,
	parseSlot,
	parseTime,
} from "../intent";

// A Monday.
const TODAY = "2026-12-14";

const intent = (said: string) => parseIntent(normalize(said));
const day = (said: string) => parseDay(normalize(said), TODAY);
const range = (said: string, bare = false) => parseRange(normalize(said), bare);

describe("normalize", () => {
	test("drops case, accents and punctuation, and writes numbers as digits", () => {
		expect(normalize("¡Avísame el Miércoles, a las Diecinueve!")).toBe(
			"avisame el miercoles a las 19",
		);
		expect(normalize("el treinta y uno de enero")).toBe("el 31 de enero");
	});
});

describe("parseIntent", () => {
	test.each<[string, Intent | null]>([
		["", "greet"],
		["Hola", "greet"],
		["¿Qué puedes hacer?", "greet"],
		["Nada más", "end"],
		["No", "end"],
		["No, gracias", "end"],
		["Adiós", "end"],
		["Cancela", "cancel"],
		["Crear un aviso", "remind"],
		["Avísame el viernes por la tarde", "remind"],
		["Quiero un aviso para el día 19", "remind"],
		["Ponme un aviso mañana", "remind"],
		["Otro aviso", "remind"],
		["Mis avisos", "reminders"],
		["¿Qué avisos tengo?", "reminders"],
		["Leerte tus avisos", "reminders"],
		["Dime mis avisos", "reminders"],
		["¿Tengo algún aviso?", "reminders"],
		["¿Tengo un aviso?", "reminders"],
		["Mi aviso", "reminders"],
		["Recuérdame mis avisos", "reminders"],
		["Mis recordatorios", "reminders"],
		["¿Qué alertas tengo?", "reminders"],
		["Crea el aviso para el viernes", "remind"],
		["Quiero crear un recordatorio", "remind"],
		["Reserva la próxima", "book"],
		["Pídeme la del jueves", "book"],
		["Quiero una cita", "book"],
		// Dictation may drop the verb.
		["Una cita", "book"],
		["Necesito cita para mañana", "book"],
		["Resérvame la primera cita", "book"],
		["Ver citas", "slots"],
		["¿Hay huecos libres?", "slots"],
		["Las citas disponibles", "slots"],
		["Patata", null],
	])("%p is %p", (said, expected) => {
		expect(intent(said)).toBe(expected);
	});
});

describe("parseDay", () => {
	test.each([
		["hoy", "2026-12-14"],
		["mañana", "2026-12-15"],
		["pasado mañana", "2026-12-16"],
		["mañana por la mañana", "2026-12-15"],
		["un aviso de mañana por la tarde", "2026-12-15"],
		["el miércoles", "2026-12-16"],
		["el domingo por la tarde", "2026-12-20"],
		// The same weekday as today is next week's.
		["el lunes", "2026-12-21"],
		["el 19", "2026-12-19"],
		["el día diecinueve", "2026-12-19"],
		["el 14", "2026-12-14"],
		// A day of the month already gone is next month's.
		["el 2", "2027-01-02"],
		["el 2 de enero", "2027-01-02"],
		["el 20 de diciembre", "2026-12-20"],
		["el 31 de enero", "2027-01-31"],
		["avísame 20 de diciembre", "2026-12-20"],
		// The answer to "¿Para qué día?".
		["19", "2026-12-19"],
	])("%p is %p", (said, expected) => {
		expect(day(said)).toBe(expected);
	});

	test.each([
		"por la mañana",
		"de 10 a 12",
		"a las 5",
		// "una" reads as "1", which is not the 1st.
		"quiero una cita",
		"reserva una",
		"tengo 2 avisos",
		"el 31 de febrero",
		"cuando sea",
	])("%p names no day", (said) => {
		expect(day(said)).toBeNull();
	});
});

describe("parseRange", () => {
	test.each([
		["por la mañana", { from: "09:00", to: "14:00" }],
		["el viernes de la mañana", { from: "09:00", to: "14:00" }],
		["por la tarde", { from: "14:00", to: "21:00" }],
		["tarde", { from: "14:00", to: "21:00" }],
		["todo el día", { from: "00:00", to: "24:00" }],
		["me da igual", { from: "00:00", to: "24:00" }],
		["de 10 a 12", { from: "10:00", to: "12:00" }],
		["entre las 10:30 y las 12", { from: "10:30", to: "12:00" }],
		["de diez a doce", { from: "10:00", to: "12:00" }],
		// The salon opens at 9, so earlier hours are the afternoon.
		["de 5 a 7", { from: "17:00", to: "19:00" }],
		["de 12 a 2", { from: "12:00", to: "14:00" }],
	])("%p is %p", (said, expected) => {
		expect(range(said)).toEqual(expected);
	});

	test("reads a lone mañana as the morning only when asked for a time", () => {
		expect(range("mañana")).toBeNull();
		expect(range("mañana", true)).toEqual({ from: "09:00", to: "14:00" });
		expect(range("la mañana", true)).toEqual({ from: "09:00", to: "14:00" });
	});

	test.each(["mañana", "el viernes", "a las 5"])("%p names no time", (said) => {
		expect(range(said)).toBeNull();
	});
});

describe("parseTime", () => {
	test.each([
		["a las 10", "10:00"],
		["a las 5", "17:00"],
		["a las 5 de la tarde", "17:00"],
		["a las 8 de la mañana", "08:00"],
		["a las diez y media", "10:30"],
		["las 11 y cuarto", "11:15"],
		["a las 12 y 45", "12:45"],
		["a las 17:30", "17:30"],
		["17:30", "17:30"],
		["a la una", "13:00"],
	])("%p is %p", (said, time) => {
		expect(parseTime(normalize(said))).toBe(time);
	});

	test.each(["mañana", "el 19", "a las 30"])("%p names no time", (said) => {
		expect(parseTime(normalize(said))).toBeNull();
	});
});

describe("parseSlot", () => {
	const slot = (said: string) => parseSlot(normalize(said), TODAY);

	test("takes the day and the time apart", () => {
		expect(slot("Resérvame la del jueves a las 5")).toEqual({
			day: "2026-12-17",
			time: "17:00",
		});
	});

	test("does not read the time as a day", () => {
		expect(slot("a las 10 de la mañana")).toEqual({ time: "10:00" });
		expect(slot("a las 10:30")).toEqual({ time: "10:30" });
		expect(slot("mañana a las 10 y 15")).toEqual({
			day: "2026-12-15",
			time: "10:15",
		});
	});

	test("is empty when neither is said", () => {
		expect(slot("reserva la próxima")).toBeNull();
	});
});
