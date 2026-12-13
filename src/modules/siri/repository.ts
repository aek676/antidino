import { createHash, randomBytes } from "node:crypto";
import type { ChatId } from "@/modules/telegram";
import type { Db } from "@/utils/db";

export type SiriTokensRepository = ReturnType<
	typeof createSiriTokensRepository
>;

const now = () =>
	Temporal.Now.instant().toString({ fractionalSecondDigits: 3 });

const hashToken = (token: string) =>
	createHash("sha256").update(token).digest("hex");

export const createSiriTokensRepository = (db: Db) => {
	const upsertToken = db.query<
		void,
		{ chatId: ChatId; hash: string; now: string }
	>(
		`INSERT INTO siri_tokens (chat_id, token_hash, created_at)
		VALUES (:chatId, :hash, :now)
		ON CONFLICT (chat_id) DO UPDATE SET token_hash = :hash, created_at = :now`,
	);

	const selectChat = db.query<{ chat_id: ChatId }, { hash: string }>(
		"SELECT chat_id FROM siri_tokens WHERE token_hash = :hash",
	);

	const issue = (chatId: ChatId): string => {
		const token = randomBytes(32).toString("base64url");
		upsertToken.run({ chatId, hash: hashToken(token), now: now() });
		return token;
	};

	const findChat = (token: string): ChatId | null =>
		selectChat.get({ hash: hashToken(token) })?.chat_id ?? null;

	return { issue, findChat };
};
