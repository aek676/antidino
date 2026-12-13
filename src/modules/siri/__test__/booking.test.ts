import { describe, expect, test } from "bun:test";
import { findSlot } from "../booking";

const TODAY = "2026-12-14";
const SLOTS = ["2026-12-15T12:00", "2026-12-15T10:00", "2026-12-17T17:00"];

describe("findSlot", () => {
	test("is the first open slot when nothing is asked for", () => {
		expect(findSlot(SLOTS, {}, TODAY)).toEqual({
			startsAt: "2026-12-15T10:00",
			exact: true,
		});
	});

	test("finds the day and time asked for", () => {
		expect(
			findSlot(SLOTS, { day: "2026-12-17", time: "17:00" }, TODAY),
		).toEqual({ startsAt: "2026-12-17T17:00", exact: true });
		expect(findSlot(SLOTS, { time: "12:00" }, TODAY)?.startsAt).toBe(
			"2026-12-15T12:00",
		);
		expect(findSlot(SLOTS, { day: "2026-12-15" }, TODAY)?.startsAt).toBe(
			"2026-12-15T10:00",
		);
	});

	test("offers the nearest when that one is not open", () => {
		expect(
			findSlot(SLOTS, { day: "2026-12-15", time: "11:30" }, TODAY),
		).toEqual({ startsAt: "2026-12-15T12:00", exact: false });
		expect(findSlot(SLOTS, { day: "2026-12-16" }, TODAY)).toEqual({
			startsAt: "2026-12-15T12:00",
			exact: false,
		});
	});

	test("prefers the earlier of two equally near", () => {
		expect(
			findSlot(SLOTS, { day: "2026-12-15", time: "11:00" }, TODAY)?.startsAt,
		).toBe("2026-12-15T10:00");
	});

	test("is null when nothing is open", () => {
		expect(findSlot([], { time: "10:00" }, TODAY)).toBeNull();
	});
});
