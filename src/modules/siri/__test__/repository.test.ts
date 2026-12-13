import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { type Db, openDatabase } from "@/utils/db";
import {
	createSiriTokensRepository,
	type SiriTokensRepository,
} from "../repository";

describe("siri tokens repository", () => {
	let db: Db;
	let repo: SiriTokensRepository;

	beforeEach(() => {
		db = openDatabase(":memory:");
		repo = createSiriTokensRepository(db);
	});
	afterEach(() => {
		db.close();
	});

	test("finds the chat a token was issued to", () => {
		const token = repo.issue(10);

		expect(token).toMatch(/^[\w-]{43}$/);
		expect(repo.findChat(token)).toBe(10);
	});

	test("does not know a token it never issued", () => {
		repo.issue(10);

		expect(repo.findChat("not-a-token")).toBeNull();
	});

	test("a new token replaces the chat's previous one", () => {
		const first = repo.issue(10);
		const second = repo.issue(10);

		expect(second).not.toBe(first);
		expect(repo.findChat(first)).toBeNull();
		expect(repo.findChat(second)).toBe(10);
	});

	test("each chat keeps its own token", () => {
		const ten = repo.issue(10);
		const eleven = repo.issue(11);

		expect(repo.findChat(ten)).toBe(10);
		expect(repo.findChat(eleven)).toBe(11);
	});

	test("stores a hash, never the token", () => {
		const token = repo.issue(10);

		const rows = db
			.query<{ token_hash: string }, []>("SELECT token_hash FROM siri_tokens")
			.all();
		expect(rows).toHaveLength(1);
		expect(rows[0]?.token_hash).not.toContain(token);
		expect(rows[0]?.token_hash).toMatch(/^[0-9a-f]{64}$/);
	});
});
