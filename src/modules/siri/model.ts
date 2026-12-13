import { t, type UnwrapSchema } from "elysia";

const reply = t.Object({
	speech: t.String(),
	url: t.Optional(t.String()),
	end: t.Optional(t.Boolean()),
});

export const SiriModel = {
	reply,
	talkBody: t.Object({
		text: t.Optional(t.String()),
		version: t.Optional(t.String()),
	}),
};

export type SiriModel = {
	[K in keyof typeof SiriModel]: UnwrapSchema<(typeof SiriModel)[K]>;
};
