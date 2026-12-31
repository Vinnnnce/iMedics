import { expect, it } from "vitest";
import { dayLabel, mergeMessages } from "./chat-view";

it("keeps time order and takes the newer copy of a message", () => {
  const first = { id: "a", createdAt: "2026-01-01T09:00:00Z", readAt: null as string | null };
  const second = { id: "b", createdAt: "2026-01-01T10:00:00Z", readAt: null };
  const merged = mergeMessages([second, first], [{ ...first, readAt: "2026-01-01T11:00:00Z" }]);
  expect(merged.map((m) => m.id)).toEqual(["a", "b"]);
  expect(merged[0].readAt).toBe("2026-01-01T11:00:00Z");
});

it("labels days relative to today", () => {
  const now = new Date(2026, 5, 10, 9);
  expect(dayLabel(new Date(2026, 5, 10, 1).toISOString(), now)).toBe("Today");
  expect(dayLabel(new Date(2026, 5, 9, 23).toISOString(), now)).toBe("Yesterday");
  expect(dayLabel(new Date(2026, 4, 1).toISOString(), now)).toContain("2026");
});
