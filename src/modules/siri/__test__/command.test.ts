import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { Bot, Context } from "grammy";
import type { BotContext } from "@/modules/telegram";
import { type Db, openDatabase } from "@/utils/db";
import { PRIVATE_ONLY, registerSiri, SHORTCUT_NAME } from "../command";
import {
	createSiriTokensRepository,
	type SiriTokensRepository,
} from "../repository";

type Handler = (ctx: Context) => unknown;

const SHORTCUT_URL = "https://www.icloud.com/shortcuts/abc123";

const setup = (repo: SiriTokensRepository, shortcutUrl?: string) => {
	const commands = new Map<string, Handler>();
	const bot = {
		command: (name: string, handler: Handler) => {
			commands.set(name, handler);
		},
	} as unknown as Bot<BotContext>;
	registerSiri(bot, { issue: repo.issue, shortcutUrl });
	return commands;
};

const send = async (
	commands: Map<string, Handler>,
	chatId: number,
	type = "private",
) => {
	const replies: { text: string; options?: unknown }[] = [];
	const ctx = {
		chatId,
		chat: { id: chatId, type },
		reply: (text: string, options?: unknown) => {
			replies.push({ text, options });
			return Promise.resolve();
		},
	} as unknown as Context;
	await commands.get("siri")?.(ctx);
	return replies;
};

const tokenIn = (text: string) => text.match(/<code>(.+)<\/code>/)?.[1] ?? "";

describe("/siri", () => {
	let db: Db;
	let repo: SiriTokensRepository;

	beforeEach(() => {
		db = openDatabase(":memory:");
		repo = createSiriTokensRepository(db);
	});
	afterEach(() => {
		db.close();
	});

	test("sends a code that links the shortcut to the chat, and the shortcut's link", async () => {
		const replies = await send(setup(repo, SHORTCUT_URL), 10);

		expect(replies).toHaveLength(1);
		const [{ text, options } = { text: "" }] = replies;
		expect(repo.findChat(tokenIn(text))).toBe(10);
		expect(text).toContain(`<a href="${SHORTCUT_URL}">${SHORTCUT_NAME}</a>`);
		expect(options).toEqual({
			parse_mode: "HTML",
			link_preview_options: { is_disabled: true },
		});
	});

	test("still sends the code before the shortcut is published", async () => {
		const [reply] = await send(setup(repo), 10);

		expect(repo.findChat(tokenIn(reply?.text ?? ""))).toBe(10);
		expect(reply?.text).not.toContain("<a ");
	});

	test("a second /siri revokes the first code", async () => {
		const commands = setup(repo, SHORTCUT_URL);
		const [first] = await send(commands, 10);
		const [second] = await send(commands, 10);

		expect(repo.findChat(tokenIn(first?.text ?? ""))).toBeNull();
		expect(repo.findChat(tokenIn(second?.text ?? ""))).toBe(10);
	});

	test("refuses to post a code in a group", async () => {
		const replies = await send(setup(repo, SHORTCUT_URL), -100, "group");

		expect(replies).toEqual([{ text: PRIVATE_ONLY, options: undefined }]);
		expect(db.query("SELECT * FROM siri_tokens").all()).toEqual([]);
	});
});
