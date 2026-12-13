import { Value } from "@sinclair/typebox/value";
import { t } from "elysia";
import { type Api, InputFile } from "grammy";
import type { Transaction } from "@/utils/db";
import avatarPath from "./avatar.jpg" with { type: "file" };
import type { BotProfileRepository } from "./repository";

const profileSchema = t.Object({
	name: t.String({
		minLength: 1,
		maxLength: 64,
	}),
	shortDescription: t.Nullable(
		t.String({
			maxLength: 120,
		}),
	),
	description: t.Nullable(
		t.String({
			maxLength: 512,
		}),
	),
});

type Profile = typeof profileSchema.static;

const PROFILE: Profile = Value.Parse(profileSchema, {
	name: "PescaElvis",
	shortDescription:
		"Te aviso cuando se libera una cita con Elvis para que la reserves al momento.",
	description:
		"Vigilo la agenda de Elvis y te aviso en cuanto se libera una cita de Corte de pelo. Desde el aviso puedes reservarla con un toque. Pulsa Iniciar para activar las alertas.",
});

export const syncProfile = async (api: Api, profile: Profile = PROFILE) => {
	const [{ name }, { short_description }, { description }] = await Promise.all([
		api.getMyName(),
		api.getMyShortDescription(),
		api.getMyDescription(),
	]);

	const updates: [string, Promise<true>][] = [];

	if (name !== profile.name) {
		updates.push(["name", api.setMyName(profile.name)]);
	}
	if (
		profile.shortDescription !== null &&
		short_description !== profile.shortDescription
	) {
		updates.push([
			"shortDescription",
			api.setMyShortDescription(profile.shortDescription),
		]);
	}
	if (profile.description !== null && description !== profile.description) {
		updates.push(["description", api.setMyDescription(profile.description)]);
	}

	await Promise.all(updates.map(([, p]) => p));
	return updates.map(([key]) => key);
};

export const loadAvatar = () => Bun.file(avatarPath).bytes();

export const syncAvatar = async (
	api: Api,
	repo: BotProfileRepository,
	transaction: Transaction,
	avatar: Uint8Array,
): Promise<boolean> => {
	const hash = new Bun.CryptoHasher("sha256").update(avatar).digest("hex");
	const me = await api.getMe();
	const current = (await api.getChat(me.id)).photo?.big_file_unique_id;
	if (
		hash === repo.get("avatar_hash") &&
		current === repo.get("avatar_file_unique_id")
	)
		return false;

	await api.setMyProfilePhoto({
		type: "static",
		photo: new InputFile(avatar, "avatar.jpg"),
	});

	const uploaded = (await api.getChat(me.id)).photo?.big_file_unique_id;
	if (!uploaded)
		throw new Error("Telegram did not return the new avatar's file_unique_id");
	transaction(() => {
		repo.set("avatar_hash", hash);
		repo.set("avatar_file_unique_id", uploaded);
	});

	return true;
};
