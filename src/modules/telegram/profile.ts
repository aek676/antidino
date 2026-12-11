import { Value } from "@sinclair/typebox/value";
import { t } from "elysia";
import type { Api } from "grammy";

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
	shortDescription: null,
	description: null,
});

export const syncProfile = async (botApi: Api, profile: Profile = PROFILE) => {
	const [{ name }, { short_description }, { description }] = await Promise.all([
		botApi.getMyName(),
		botApi.getMyShortDescription(),
		botApi.getMyDescription(),
	]);

	const updates: [string, Promise<true>][] = [];

	if (name !== profile.name) {
		updates.push(["name", botApi.setMyName(profile.name)]);
	}
	if (
		profile.shortDescription !== null &&
		short_description !== profile.shortDescription
	) {
		updates.push([
			"shortDescription",
			botApi.setMyShortDescription(profile.shortDescription),
		]);
	}
	if (profile.description !== null && description !== profile.description) {
		updates.push(["description", botApi.setMyDescription(profile.description)]);
	}

	await Promise.all(updates.map(([, p]) => p));
	return updates.map(([key]) => key);
};
