import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Elysia, t } from "elysia";
import {
	createRemindersRepository,
	createRemindersService,
	MAX_REMINDERS,
} from "@/modules/reminders";
import { PENDING_TTL_MS, SIRI_PATH, siri } from "@/modules/siri";
import { createSubscribersRepository } from "@/modules/telegram";
import { createTransaction, type Db, openDatabase } from "@/utils/db";
import { SHORTCUT_VERSION } from "../command";
import { createSiriTokensRepository } from "../repository";
import * as speech from "../speech";

const CHAT = 10;
// 2026-12-14 10:00 in Madrid, a Monday.
const START = Temporal.Instant.from("2026-12-14T09:00:00Z");

type Reply = { speech: string; url?: string; end?: boolean };

describe(`${SIRI_PATH} API`, () => {
	let db: Db;
	let token: string;
	let now: Temporal.Instant;
	let openSlots: string[];
	let matchingSentTo: { chatId: number; slots: string[] }[];
	let plugin: ReturnType<typeof siri>;

	beforeEach(() => {
		db = openDatabase(":memory:");
		now = START;
		openSlots = [];
		matchingSentTo = [];
		const tokens = createSiriTokensRepository(db);
		token = tokens.issue(CHAT);
		plugin = siri({
			tokens,
			listSlots: () => openSlots,
			slotUrl: (startsAt) => `https://bot.example/book/${startsAt}`,
			reminders: createRemindersService({
				repo: createRemindersRepository(db),
				subscribers: createSubscribersRepository(db),
				sendMatching: (chatId, isMatch) => {
					matchingSentTo.push({ chatId, slots: openSlots.filter(isMatch) });
					return Promise.resolve();
				},
				transaction: createTransaction(db),
				config: { timeZone: "Europe/Madrid", daysAhead: 31 },
				now: () => now,
			}),
			now: () => now,
		});
	});
	afterEach(() => {
		db.close();
	});

	/** Sent as the current shortcut does, unless the body has its own `version`. */
	const request = async (body: object, auth: string | null = token) => {
		const headers = new Headers({ "content-type": "application/json" });
		if (auth !== null) headers.set("authorization", `Bearer ${auth}`);
		const res = await plugin.handle(
			new Request(`http://localhost${SIRI_PATH}/talk`, {
				method: "POST",
				headers,
				body: JSON.stringify({ version: String(SHORTCUT_VERSION), ...body }),
			}),
		);
		return { status: res.status, body: (await res.json()) as Reply };
	};

	const say = async (text: string) => (await request({ text })).body;

	describe("authentication", () => {
		test("ends the conversation without a token, saying how to fix it", async () => {
			const res = await request({ text: "" }, null);

			expect(res.status).toBe(401);
			expect(res.body).toEqual({ speech: speech.UNLINKED, end: true });
		});

		test("ends the conversation with an unknown token", async () => {
			const res = await request({ text: "" }, "nope");

			expect(res.status).toBe(401);
			expect(res.body.end).toBe(true);
		});

		test("leaves the app's other routes alone", async () => {
			const host = new Elysia().use(plugin).post("/other", ({ body }) => body, {
				body: t.Object({ n: t.Number() }),
			});
			const post = (body: unknown) =>
				host.handle(
					new Request("http://localhost/other", {
						method: "POST",
						headers: { "content-type": "application/json" },
						body: JSON.stringify(body),
					}),
				);

			expect((await post({ n: 1 })).status).toBe(200);
			const invalid = await post({});
			expect(invalid.status).toBe(422);
			expect(await invalid.text()).not.toContain(speech.NOT_UNDERSTOOD);
		});
	});

	test.each([
		["missing", undefined],
		["older", String(SHORTCUT_VERSION - 1)],
	])(
		"asks to install the new shortcut when its version is %s",
		async (_, version) => {
			// An undefined version is left out of the JSON.
			const res = await request({ text: "Ver citas", version });

			expect(res.body).toEqual({ speech: speech.OUTDATED, end: true });
		},
	);

	test("sends the version the server expects", async () => {
		const source = await Bun.file("siri/cita-de-elvis.cherri").text();

		expect(source).toContain(`const version = "${SHORTCUT_VERSION}"`);
	});

	test("answers a malformed body with something to say", async () => {
		const res = await request({ text: 5 });

		expect(res.status).toBe(400);
		expect(res.body).toEqual({ speech: speech.NOT_UNDERSTOOD });
	});

	test("starts with the options when nothing was said", async () => {
		expect(await say("")).toEqual({ speech: speech.GREETING });
		expect((await request({})).body).toEqual({ speech: speech.GREETING });
	});

	test("asks again when it does not understand", async () => {
		expect(await say("patata")).toEqual({ speech: speech.NOT_UNDERSTOOD });
	});

	test("ends when the user has nothing else", async () => {
		expect(await say("Nada más")).toEqual({
			speech: speech.GOODBYE,
			end: true,
		});
	});

	test("reads the open slots, saying each day's date, and asks for more", async () => {
		openSlots = ["2026-12-14T17:00", "2026-12-15T10:00"];

		expect(await say("Ver citas")).toEqual({
			speech:
				"Elvis tiene 2 citas libres. Hoy lunes 14 de diciembre a las 17. Mañana martes 15 de diciembre a las 10. ¿Quieres algo más?",
		});
	});

	describe("booking", () => {
		const opened = (startsAt: string) => ({
			speech: speech.OPENING,
			url: `https://bot.example/book/${startsAt}`,
			end: true,
		});

		test("reads the first slot back and opens it on a yes", async () => {
			openSlots = ["2026-12-15T11:00", "2026-12-15T10:00"];

			expect(await say("Reserva la próxima")).toEqual({
				speech:
					"¿Te abro Fresha para reservar la cita de mañana martes 15 de diciembre a las 10?",
			});
			expect(await say("Sí")).toEqual(opened("2026-12-15T10:00"));
		});

		test("books the day and time asked for", async () => {
			openSlots = ["2026-12-15T10:00", "2026-12-17T17:00", "2026-12-17T17:30"];

			expect((await say("Resérvame la del jueves a las 5")).speech).toBe(
				"¿Te abro Fresha para reservar la cita del jueves 17 de diciembre a las 17?",
			);
			expect(await say("Vale")).toEqual(opened("2026-12-17T17:00"));
		});

		test.each([
			["a las 5 y media", "2026-12-17T17:30"],
			["a las 17:30", "2026-12-17T17:30"],
			["a las 10 de la mañana", "2026-12-15T10:00"],
			["el jueves", "2026-12-17T17:00"],
		])("understands %p", async (said, startsAt) => {
			openSlots = ["2026-12-15T10:00", "2026-12-17T17:00", "2026-12-17T17:30"];
			await say(`Reserva ${said}`);

			expect(await say("Sí")).toEqual(opened(startsAt));
		});

		test("reads the first slot back for a plain request", async () => {
			openSlots = ["2026-12-15T10:00"];

			expect((await say("Quiero una cita")).speech).toBe(
				"¿Te abro Fresha para reservar la cita de mañana martes 15 de diciembre a las 10?",
			);
		});

		test("books one of the slots just read", async () => {
			openSlots = ["2026-12-14T17:00", "2026-12-15T10:00"];
			await say("Ver citas");

			expect((await say("La de las 10")).speech).toBe(
				"¿Te abro Fresha para reservar la cita de mañana martes 15 de diciembre a las 10?",
			);
		});

		test("offers the nearest slot when that one is not free", async () => {
			openSlots = ["2026-12-15T10:00", "2026-12-15T12:00", "2026-12-16T11:00"];

			expect((await say("Resérvame mañana a las 11")).speech).toBe(
				"Mañana martes 15 de diciembre a las 11 no hay cita libre. La más cercana es mañana martes 15 de diciembre a las 10. ¿Te abro Fresha para reservarla?",
			);
			expect(await say("Sí")).toEqual(opened("2026-12-15T10:00"));
		});

		test("says when a day has no slots", async () => {
			openSlots = ["2026-12-17T10:00"];

			expect((await say("Reserva una el miércoles")).speech).toStartWith(
				"Pasado mañana miércoles 16 de diciembre no hay citas libres. La más cercana es el jueves 17 de diciembre a las 10.",
			);
		});

		test("takes another day or time instead of a yes", async () => {
			openSlots = ["2026-12-15T10:00", "2026-12-15T12:00"];
			await say("Reserva la próxima");

			expect((await say("No, a las 12")).speech).toBe(
				"¿Te abro Fresha para reservar la cita de mañana martes 15 de diciembre a las 12?",
			);
		});

		test("does not open Fresha on a no", async () => {
			openSlots = ["2026-12-15T10:00"];
			await say("Reserva la próxima");

			expect(await say("No")).toEqual({
				speech: speech.more(speech.NOT_BOOKED),
			});
		});

		test("offers another slot when the one read back is gone", async () => {
			openSlots = ["2026-12-15T10:00", "2026-12-15T12:00"];
			await say("Reserva la próxima");
			openSlots = ["2026-12-15T12:00"];

			expect((await say("Sí")).speech).toBe(
				"Mañana martes 15 de diciembre a las 10 no hay cita libre. La más cercana es mañana martes 15 de diciembre a las 12. ¿Te abro Fresha para reservarla?",
			);
		});

		test("asks again after silence, and drops it for another request", async () => {
			openSlots = ["2026-12-15T10:00"];
			await say("Reserva la próxima");

			expect((await say("")).speech).toEndWith(speech.REPEAT_CONFIRM);
			expect((await say("Mis avisos")).speech).toStartWith(
				"No tienes ningún aviso.",
			);
		});

		test("carries on when there is nothing to book", async () => {
			expect(await say("Reserva la próxima")).toEqual({
				speech: speech.more(speech.NO_SLOTS),
			});
		});
	});

	describe("reminders", () => {
		const reminderDays = () =>
			createRemindersRepository(db)
				.listByChat(CHAT, "2026-12-14")
				.map(({ day, from, to }) => ({ day, from, to }));

		test("reads one said in a single sentence back, and saves it on a yes", async () => {
			expect(await say("Quiero un aviso para el viernes por la tarde")).toEqual(
				{ speech: "¿Te aviso el viernes 18 de diciembre por la tarde?" },
			);
			expect(reminderDays()).toEqual([]);

			expect(await say("Sí")).toEqual({
				speech:
					"Hecho. Te aviso por Telegram si sale una cita el viernes 18 de diciembre por la tarde. ¿Quieres algo más?",
			});
			expect(reminderDays()).toEqual([
				{ day: "2026-12-18", from: "14:00", to: "21:00" },
			]);
			expect((await say("Mis avisos")).speech).toBe(
				"Tienes un aviso: el viernes 18 de diciembre por la tarde. ¿Quieres algo más?",
			);
		});

		test("says the date of today and tomorrow too", async () => {
			expect((await say("Avísame mañana por la mañana")).speech).toBe(
				"¿Te aviso mañana martes 15 de diciembre por la mañana?",
			);
		});

		test.each(["vale", "sí, por favor", "claro", "de acuerdo"])(
			"takes %p as a yes",
			async (yes) => {
				await say("Avísame el viernes por la tarde");

				expect((await say(yes)).speech).toStartWith("Hecho.");
			},
		);

		test("starts over on a no", async () => {
			await say("Avísame el viernes por la tarde");

			expect(await say("No")).toEqual({ speech: speech.ASK_AGAIN });
			expect(reminderDays()).toEqual([]);
			expect((await say("El sábado todo el día")).speech).toBe(
				"¿Te aviso el sábado 19 de diciembre todo el día?",
			);
		});

		test("takes a correction and reads it back again", async () => {
			await say("Avísame el viernes por la tarde");

			expect((await say("No, el sábado")).speech).toBe(
				"¿Te aviso el sábado 19 de diciembre por la tarde?",
			);
			await say("Sí");
			expect(reminderDays()).toEqual([
				{ day: "2026-12-19", from: "14:00", to: "21:00" },
			]);
		});

		test("asks for a yes or a no when the answer is neither", async () => {
			await say("Avísame el viernes por la tarde");

			expect((await say("patata")).speech).toBe(
				`¿Te aviso el viernes 18 de diciembre por la tarde? ${speech.REPEAT_CONFIRM}`,
			);
			expect((await say("sí")).speech).toStartWith("Hecho.");
		});

		test("can be cancelled when read back", async () => {
			await say("Avísame el viernes por la tarde");

			expect(await say("Cancela")).toEqual({
				speech: speech.more(speech.CANCELLED),
			});
			expect(reminderDays()).toEqual([]);
		});

		test("asks for the day and then the time", async () => {
			expect(await say("Crear un aviso")).toEqual({ speech: speech.ASK_DAY });
			expect(await say("mañana")).toEqual({
				speech:
					"Mañana martes 15 de diciembre, ¿por la mañana, por la tarde o todo el día?",
			});
			// After "¿por la mañana o por la tarde?", a lone "mañana" is the morning.
			expect((await say("mañana")).speech).toBe(
				"¿Te aviso mañana martes 15 de diciembre por la mañana?",
			);
		});

		test("asks only for what is missing", async () => {
			expect(await say("Avísame por la tarde")).toEqual({
				speech: speech.ASK_DAY,
			});
			expect((await say("el 19")).speech).toBe(
				"¿Te aviso el sábado 19 de diciembre por la tarde?",
			);
		});

		test("takes hours as the time", async () => {
			expect((await say("Avísame el 19 de 10 a 12")).speech).toBe(
				"¿Te aviso el sábado 19 de diciembre de 10 a 12?",
			);
		});

		test("asks again when the answer is not a day or a time", async () => {
			await say("Crear un aviso");

			expect(await say("cuando puedas")).toEqual({
				speech: speech.REPEAT_DAY,
			});
			await say("hoy");
			expect(await say("pronto")).toEqual({
				speech: speech.repeatRange("2026-12-14", "2026-12-14"),
			});
		});

		test("asks again after silence", async () => {
			await say("Crear un aviso");

			expect(await say("")).toEqual({ speech: speech.REPEAT_DAY });
		});

		test("drops the reminder for another request", async () => {
			openSlots = ["2026-12-15T10:00"];
			await say("Crear un aviso");

			expect((await say("Ver citas")).speech).toStartWith(
				"Elvis tiene una cita libre.",
			);
			// Not the reminder's day any more: right after the slots, it books tomorrow's.
			expect((await say("mañana")).speech).toStartWith("¿Te abro Fresha");
		});

		test("can be cancelled halfway", async () => {
			await say("Crear un aviso");

			expect(await say("Cancela")).toEqual({
				speech: speech.more(speech.CANCELLED),
			});
			expect((await say("Mis avisos")).speech).toStartWith(
				"No tienes ningún aviso.",
			);
		});

		test("forgets a half-made reminder after a while", async () => {
			await say("Crear un aviso");
			now = now.add({ milliseconds: PENDING_TTL_MS });

			expect(await say("mañana")).toEqual({ speech: speech.NOT_UNDERSTOOD });
		});

		test("keeps each chat's half-made reminder apart", async () => {
			const other = createSiriTokensRepository(db).issue(11);
			await say("Crear un aviso");

			expect((await request({ text: "mañana" }, other)).body).toEqual({
				speech: speech.NOT_UNDERSTOOD,
			});
			expect((await say("mañana")).speech).toStartWith("Mañana martes");
		});

		test("asks for another day when that one cannot be watched", async () => {
			// The 13th of December is already gone, so it is next year's.
			expect(await say("Avísame el 13 de diciembre por la tarde")).toEqual({
				speech: `${speech.tooFar(31)} ${speech.ASK_DAY}`,
			});
			// The time is kept.
			expect((await say("el viernes")).speech).toBe(
				"¿Te aviso el viernes 18 de diciembre por la tarde?",
			);
		});

		test("says how many slots already match, which Telegram gets", async () => {
			openSlots = ["2026-12-15T10:00", "2026-12-15T15:00", "2026-12-16T10:00"];
			await say("Avísame mañana todo el día");

			expect((await say("Sí")).speech).toContain(
				"Ahora mismo ya hay 2 citas libres",
			);
			expect(matchingSentTo).toEqual([
				{ chatId: CHAT, slots: ["2026-12-15T10:00", "2026-12-15T15:00"] },
			]);
		});

		test("does not add the same reminder twice", async () => {
			await say("Avísame el viernes por la tarde");
			await say("Sí");
			await say("Avísame el viernes por la tarde");

			expect((await say("Sí")).speech).toBe(
				speech.more(
					"Ya tenías un aviso para el viernes 18 de diciembre por la tarde.",
				),
			);
		});

		test("refuses one past the limit", async () => {
			for (let day = 15; day < 15 + MAX_REMINDERS; day++) {
				await say(`Avísame el ${day} por la tarde`);
				await say("Sí");
			}
			await say("Avísame el 30 por la tarde");

			expect((await say("Sí")).speech).toBe(
				speech.more(speech.limit(MAX_REMINDERS)),
			);
		});

		test("only reads the chat's own reminders", async () => {
			createRemindersRepository(db).insert(11, {
				day: "2026-12-18",
				from: "14:00",
				to: "21:00",
			});

			expect((await say("Mis avisos")).speech).toBe(
				speech.more("No tienes ningún aviso."),
			);
		});
	});
});
