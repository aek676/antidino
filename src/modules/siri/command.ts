import type { Bot } from "grammy";
import type { BotContext, ChatId } from "@/modules/telegram";

export const SHORTCUT_NAME = "Cita de Elvis";

export const SHORTCUT_VERSION = 1;

export type SiriCommandDeps = {
	issue: (chatId: ChatId) => string;
	shortcutUrl?: string;
};

export const PRIVATE_ONLY =
	"Escríbeme /siri por privado: el código es personal y no conviene que lo vea nadie más.";

export const instructions = (token: string, shortcutUrl?: string): string =>
	[
		"<b>🎙️ Usa el bot con Siri</b>",
		[
			shortcutUrl
				? `1. Instala el atajo <a href="${shortcutUrl}">${SHORTCUT_NAME}</a>.`
				: `1. Instala el atajo «${SHORTCUT_NAME}» (pídeselo a quien gestiona el bot).`,
			"2. Cuando te pida el código, pega este (tócalo para copiarlo):",
			`<code>${token}</code>`,
			`3. Di «Oye Siri, ${SHORTCUT_NAME}» y pídele lo que quieras: «ver citas», «quiero una cita para el jueves a las 5», «quiero un aviso para el viernes por la tarde» o «mis avisos». Para terminar, di «nada más».`,
		].join("\n"),
		"Este código sustituye al anterior, si tenías uno. No lo compartas: con él se pueden ver y crear tus avisos.",
	].join("\n\n");

export const registerSiri = (bot: Bot<BotContext>, deps: SiriCommandDeps) => {
	bot.command("siri", (ctx) => {
		if (ctx.chat.type !== "private") return ctx.reply(PRIVATE_ONLY);

		return ctx.reply(instructions(deps.issue(ctx.chatId), deps.shortcutUrl), {
			parse_mode: "HTML",
			link_preview_options: { is_disabled: true },
		});
	});
};
