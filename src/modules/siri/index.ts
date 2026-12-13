import { Elysia } from "elysia";
import { SHORTCUT_VERSION } from "./command";
import { SiriModel } from "./model";
import { createSiriService, type SiriDeps } from "./service";
import * as speech from "./speech";

export { registerSiri } from "./command";
export { createSiriTokensRepository } from "./repository";
export { PENDING_TTL_MS, type SiriDeps } from "./service";

export const SIRI_PATH = "/siri";

export const siri = (deps: SiriDeps) => {
	const service = createSiriService(deps);

	return new Elysia({ name: "siri", prefix: SIRI_PATH })
		.onError(({ code, status }) => {
			if (code === "VALIDATION")
				return status(400, { speech: speech.NOT_UNDERSTOOD });
		})
		.resolve(({ headers, status }) => {
			const chatId = service.authenticate(headers.authorization);
			if (chatId === null)
				return status(401, { speech: speech.UNLINKED, end: true });
			return { chatId };
		})
		.post(
			"/talk",
			({ chatId, body }) =>
				Number(body.version ?? 0) < SHORTCUT_VERSION
					? { speech: speech.OUTDATED, end: true }
					: service.talk(chatId, body.text ?? ""),
			{ body: SiriModel.talkBody },
		);
};
