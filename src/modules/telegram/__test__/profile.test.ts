import { describe, expect, test } from "bun:test";
import type { Api } from "grammy";
import { syncProfile } from "../profile";

type Current = {
	name: string;
	shortDescription: string;
	description: string;
};

type Call = { method: string; value: string };

const fakeApi = (current: Current) => {
	const calls: Call[] = [];
	const api = {
		getMyName: () => Promise.resolve({ name: current.name }),
		getMyShortDescription: () =>
			Promise.resolve({ short_description: current.shortDescription }),
		getMyDescription: () =>
			Promise.resolve({ description: current.description }),
		setMyName: (value: string) => {
			calls.push({ method: "setMyName", value });
			return Promise.resolve(true);
		},
		setMyShortDescription: (value: string) => {
			calls.push({ method: "setMyShortDescription", value });
			return Promise.resolve(true);
		},
		setMyDescription: (value: string) => {
			calls.push({ method: "setMyDescription", value });
			return Promise.resolve(true);
		},
	} as unknown as Api;
	return { api, calls };
};

const CURRENT: Current = {
	name: "PescaElvis",
	shortDescription: "Corta",
	description: "Larga",
};

describe("syncProfile", () => {
	test("writes nothing when the bot already matches", async () => {
		const { api, calls } = fakeApi(CURRENT);

		const changed = await syncProfile(api, {
			name: CURRENT.name,
			shortDescription: CURRENT.shortDescription,
			description: CURRENT.description,
		});

		expect(calls).toEqual([]);
		expect(changed).toEqual([]);
	});

	test("writes only the name when only the name differs", async () => {
		const { api, calls } = fakeApi(CURRENT);

		const changed = await syncProfile(api, {
			name: "AntiDino",
			shortDescription: CURRENT.shortDescription,
			description: CURRENT.description,
		});

		expect(calls).toEqual([{ method: "setMyName", value: "AntiDino" }]);
		expect(changed).toEqual(["name"]);
	});

	test("writes only the description when only the description differs", async () => {
		const { api, calls } = fakeApi(CURRENT);

		const changed = await syncProfile(api, {
			name: CURRENT.name,
			shortDescription: CURRENT.shortDescription,
			description: "Otra descripción",
		});

		expect(calls).toEqual([
			{ method: "setMyDescription", value: "Otra descripción" },
		]);
		expect(changed).toEqual(["description"]);
	});

	test("leaves the texts set to null alone", async () => {
		const { api, calls } = fakeApi(CURRENT);

		const changed = await syncProfile(api, {
			name: CURRENT.name,
			shortDescription: null,
			description: null,
		});

		expect(calls).toEqual([]);
		expect(changed).toEqual([]);
	});
});
