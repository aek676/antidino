import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { Api } from "grammy";
import {
	createTransaction,
	type Db,
	openDatabase,
	type Transaction,
} from "@/utils/db";
import { syncAvatar, syncProfile } from "../profile";
import {
	type BotProfileRepository,
	createBotProfileRepository,
} from "../repository";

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
			name: "OtroNombre",
			shortDescription: CURRENT.shortDescription,
			description: CURRENT.description,
		});

		expect(calls).toEqual([{ method: "setMyName", value: "OtroNombre" }]);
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

const fakeAvatarApi = (photo: string | undefined, noIdAfterUpload = false) => {
	let current = photo;
	let uploads = 0;
	const api = {
		getMe: () => Promise.resolve({ id: 1 }),
		getChat: () =>
			Promise.resolve(
				current === undefined ? {} : { photo: { big_file_unique_id: current } },
			),
		setMyProfilePhoto: () => {
			uploads++;
			current = noIdAfterUpload ? undefined : `uploaded-${uploads}`;
			return Promise.resolve(true);
		},
	} as unknown as Api;
	return { api, uploads: () => uploads };
};

const sha256 = (bytes: Uint8Array) =>
	new Bun.CryptoHasher("sha256").update(bytes).digest("hex");

const AVATAR = new Uint8Array([1, 2, 3]);

describe("syncAvatar", () => {
	let db: Db;
	let repo: BotProfileRepository;
	let transaction: Transaction;

	beforeEach(() => {
		db = openDatabase(":memory:");
		repo = createBotProfileRepository(db);
		transaction = createTransaction(db);
	});
	afterEach(() => {
		db.close();
	});

	test("uploads the avatar the first time and remembers it", async () => {
		const { api, uploads } = fakeAvatarApi(undefined);

		const uploaded = await syncAvatar(api, repo, transaction, AVATAR);

		expect(uploaded).toBe(true);
		expect(uploads()).toBe(1);
		expect(repo.get("avatar_hash")).toBe(sha256(AVATAR));
		expect(repo.get("avatar_file_unique_id")).toBe("uploaded-1");
	});

	test("uploads nothing when the file and the photo in Telegram match", async () => {
		repo.set("avatar_hash", sha256(AVATAR));
		repo.set("avatar_file_unique_id", "photo-1");
		const { api, uploads } = fakeAvatarApi("photo-1");
		const uploaded = await syncAvatar(api, repo, transaction, AVATAR);
		expect(uploaded).toBeFalse();
		expect(uploads()).toBe(0);
	});

	test("uploads again when the file changed", async () => {
		repo.set("avatar_hash", sha256(AVATAR));
		repo.set("avatar_file_unique_id", "photo-1");
		const { api, uploads } = fakeAvatarApi("photo-1");
		const newAvatar = new Uint8Array([4, 5, 6]);

		const uploaded = await syncAvatar(api, repo, transaction, newAvatar);

		expect(uploaded).toBeTrue();
		expect(uploads()).toBe(1);
		expect(repo.get("avatar_hash")).toBe(sha256(newAvatar));
		expect(repo.get("avatar_file_unique_id")).toBe("uploaded-1");
	});

	test("puts the avatar back when the photo was changed by hand", async () => {
		repo.set("avatar_hash", sha256(AVATAR));
		repo.set("avatar_file_unique_id", "photo-1");
		const { api, uploads } = fakeAvatarApi("someone-elses-photo");
		const uploaded = await syncAvatar(api, repo, transaction, AVATAR);
		expect(uploaded).toBeTrue();
		expect(uploads()).toBe(1);
	});

	test("remembers nothing when Telegram gives no id after the upload", async () => {
		const { api, uploads } = fakeAvatarApi(undefined, true);

		await expect(syncAvatar(api, repo, transaction, AVATAR)).rejects.toThrow(
			"file_unique_id",
		);

		expect(uploads()).toBe(1);
		expect(repo.get("avatar_hash")).toBeNull();
		expect(repo.get("avatar_file_unique_id")).toBeNull();
	});
});
