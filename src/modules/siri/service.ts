import {
	MAX_REMINDERS,
	matches,
	type ReminderModel,
	type RemindersService,
} from "@/modules/reminders";
import type { ChatId } from "@/modules/telegram";
import { log } from "@/utils/logger";
import { findSlot, slotParts, type Wanted } from "./booking";
import {
	type Intent,
	normalize,
	parseDay,
	parseIntent,
	parseRange,
	parseSlot,
} from "./intent";
import type { SiriModel } from "./model";
import type { SiriTokensRepository } from "./repository";
import * as speech from "./speech";

export type SiriDeps = {
	tokens: Pick<SiriTokensRepository, "findChat">;
	listSlots: () => string[];
	slotUrl: (startsAt: string) => string;
	reminders: Pick<
		RemindersService,
		"today" | "daysAhead" | "isBookable" | "listActive" | "save"
	>;
	now?: () => Temporal.Instant;
};

type Reply = SiriModel["reply"];

type Draft = { day?: string; from?: string; to?: string; confirming?: true };

type Pending =
	| { kind: "reminder"; draft: Draft }
	| { kind: "booking"; startsAt: string }
	| { kind: "slots" };

export const PENDING_TTL_MS = 5 * 60 * 1000;

const BEARER = /^Bearer\s+(\S+)$/i;

const YES =
	/^(si|vale|claro|correcto|exacto|perfecto|de acuerdo|eso es|venga|ok|okay|afirmativo|adelante|dale|reservala|reservamela|abrela)\b/;
const NO = /^no\b/;

const more = (text: string): Reply => ({ speech: speech.more(text) });

type Complete = Draft & ReminderModel["reminderRange"];

const complete = (draft: Draft): draft is Complete =>
	draft.day !== undefined && draft.from !== undefined && draft.to !== undefined;

const sameReminder = (a: Draft, b: Draft) =>
	a.day === b.day && a.from === b.from && a.to === b.to;

export const createSiriService = (deps: SiriDeps) => {
	const { reminders } = deps;
	const now = () => (deps.now ?? Temporal.Now.instant)().epochMilliseconds;

	const pendings = new Map<ChatId, { pending: Pending; expiresAt: number }>();

	const takePending = (chatId: ChatId): Pending | null => {
		const entry = pendings.get(chatId);
		pendings.delete(chatId);
		return entry && entry.expiresAt > now() ? entry.pending : null;
	};

	const keep = (chatId: ChatId, pending: Pending, reply: Reply): Reply => {
		pendings.set(chatId, { pending, expiresAt: now() + PENDING_TTL_MS });
		return reply;
	};

	const ask = (chatId: ChatId, draft: Draft, text: string): Reply =>
		keep(chatId, { kind: "reminder", draft }, { speech: text });

	const authenticate = (authorization: string | undefined): ChatId | null => {
		const token = authorization?.trim().match(BEARER)?.[1];
		return token ? deps.tokens.findChat(token) : null;
	};

	const slots = (chatId: ChatId): Reply => {
		const open = deps.listSlots();
		const reply = more(speech.slots(open, reminders.today()));
		return open.length === 0 ? reply : keep(chatId, { kind: "slots" }, reply);
	};

	const book = (chatId: ChatId, wanted: Wanted): Reply => {
		const today = reminders.today();
		const found = findSlot(deps.listSlots(), wanted, today);
		if (found === null) return more(speech.NO_SLOTS);
		const { startsAt } = found;
		return keep(
			chatId,
			{ kind: "booking", startsAt },
			{
				speech: found.exact
					? speech.confirmBooking(startsAt, today)
					: `${speech.notFree(wanted, today)} ${speech.nearest(startsAt, today)}`,
			},
		);
	};

	const answerBooking = (
		chatId: ChatId,
		startsAt: string,
		text: string,
		intent: Intent | null,
	): Reply | null => {
		const wanted = parseSlot(text, reminders.today());
		if (wanted) return book(chatId, wanted);
		if (YES.test(text))
			return deps.listSlots().includes(startsAt)
				? { speech: speech.OPENING, url: deps.slotUrl(startsAt), end: true }
				: book(chatId, slotParts(startsAt));
		if (NO.test(text) || intent === "cancel") return more(speech.NOT_BOOKED);
		if (intent === "end") return { speech: speech.GOODBYE, end: true };
		if (text !== "" && intent !== null && intent !== "book") return null;
		return keep(
			chatId,
			{ kind: "booking", startsAt },
			{
				speech: `${speech.confirmBooking(startsAt, reminders.today())} ${speech.REPEAT_CONFIRM}`,
			},
		);
	};

	const listReminders = (chatId: ChatId): Reply =>
		more(speech.reminders(reminders.listActive(chatId), reminders.today()));

	const tooFar = (chatId: ChatId, draft: Draft): Reply =>
		ask(
			chatId,
			{ from: draft.from, to: draft.to },
			`${speech.tooFar(reminders.daysAhead)} ${speech.ASK_DAY}`,
		);

	const remind = (chatId: ChatId, draft: Draft): Reply => {
		const today = reminders.today();
		if (draft.day === undefined) return ask(chatId, draft, speech.ASK_DAY);
		if (!reminders.isBookable(draft.day)) return tooFar(chatId, draft);
		if (!complete(draft))
			return ask(chatId, draft, speech.askRange(draft.day, today));
		return ask(
			chatId,
			{ ...draft, confirming: true },
			speech.confirm(draft, today),
		);
	};

	const save = async (chatId: ChatId, draft: Complete): Promise<Reply> => {
		const { day, from, to } = draft;
		const result = await reminders.save(chatId, { day, from, to });
		const today = reminders.today();

		switch (result.status) {
			case "expired":
				return tooFar(chatId, draft);
			case "limit":
				return more(speech.limit(MAX_REMINDERS));
			case "duplicate":
				return more(speech.duplicate(result.reminder, today));
			case "added": {
				const open = deps
					.listSlots()
					.filter((startsAt) => matches(result.reminder, startsAt)).length;
				return more(speech.added(result.reminder, today, open));
			}
		}
	};

	const fill = (draft: Draft, text: string): Draft | null => {
		const awaitingRange = draft.day !== undefined;
		const day = parseDay(text, reminders.today()) ?? undefined;
		const range = parseRange(text, awaitingRange);
		if (day === undefined && range === null) return null;
		const { day: oldDay, from, to } = draft;
		return { day: day ?? oldDay, from, to, ...range };
	};

	const repeat = (chatId: ChatId, draft: Draft): Reply => {
		const today = reminders.today();
		if (draft.confirming && complete(draft))
			return ask(
				chatId,
				draft,
				`${speech.confirm(draft, today)} ${speech.REPEAT_CONFIRM}`,
			);
		if (draft.day === undefined) return ask(chatId, draft, speech.REPEAT_DAY);
		return ask(chatId, draft, speech.repeatRange(draft.day, today));
	};

	const answerConfirm = async (
		chatId: ChatId,
		draft: Complete,
		text: string,
		intent: Intent | null,
	): Promise<Reply> => {
		const corrected = fill(draft, text);
		if (corrected && !sameReminder(corrected, draft))
			return remind(chatId, corrected);
		if (YES.test(text)) return await save(chatId, draft);
		if (NO.test(text)) return ask(chatId, {}, speech.ASK_AGAIN);
		if (intent === "cancel") return more(speech.CANCELLED);
		if (intent === "end") return { speech: speech.GOODBYE, end: true };
		return repeat(chatId, draft);
	};

	const answer = (chatId: ChatId, intent: Intent | null, text: string) => {
		switch (intent) {
			case "greet":
				return { speech: speech.GREETING };
			case "end":
				return { speech: speech.GOODBYE, end: true };
			case "cancel":
				return more(speech.CANCELLED);
			case "remind":
				return remind(chatId, fill({}, text) ?? {});
			case "reminders":
				return listReminders(chatId);
			case "book":
				return book(chatId, parseSlot(text, reminders.today()) ?? {});
			case "slots":
				return slots(chatId);
			case null:
				return { speech: speech.NOT_UNDERSTOOD };
		}
	};

	const talk = async (chatId: ChatId, said: string): Promise<Reply> => {
		const text = normalize(said);
		const intent = parseIntent(text);
		const pending = takePending(chatId);
		log.debug({ chatId, said, intent, pending }, "siri heard");

		if (pending?.kind === "booking") {
			const reply = answerBooking(chatId, pending.startsAt, text, intent);
			if (reply) return reply;
		}

		if (
			pending?.kind === "slots" &&
			(intent === null || intent === "slots" || intent === "book")
		) {
			const wanted = parseSlot(text, reminders.today());
			if (wanted) return book(chatId, wanted);
		}

		const draft = pending?.kind === "reminder" ? pending.draft : null;
		if (draft) {
			if (text === "") return repeat(chatId, draft);
			if (draft.confirming && complete(draft))
				return await answerConfirm(chatId, draft, text, intent);
			if (intent !== "greet" && intent !== "end" && intent !== "cancel") {
				const filled = fill(draft, text);
				if (filled) return remind(chatId, filled);
				if (intent === null) return repeat(chatId, draft);
			}
		}

		return answer(chatId, intent, text);
	};

	return { authenticate, talk };
};
