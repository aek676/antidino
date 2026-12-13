import type { Migration } from "@/utils/db/types";

export const siriTokens: Migration = {
	name: "siri-tokens",
	up: (db) => {
		db.run(`
			CREATE TABLE siri_tokens (
				chat_id INTEGER PRIMARY KEY,
				token_hash TEXT NOT NULL UNIQUE,
				created_at TEXT NOT NULL
			)
		`);
	},
};
