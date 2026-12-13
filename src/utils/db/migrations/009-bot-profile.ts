import type { Migration } from "@/utils/db/types";

export const botProfile: Migration = {
	name: "bot-profile",
	up: (db) => {
		db.run(`
			CREATE TABLE bot_profile (
				key TEXT PRIMARY KEY,
				value TEXT NOT NULL,
				updated_at TEXT NOT NULL
			)
		`);
	},
};
