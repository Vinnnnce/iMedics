import { describe, expect, it } from "vitest";
import { parseTeamMembers } from "./team";

describe("team profiles", () => {
  it("accepts empty lists and valid profiles", () => {
    expect(parseTeamMembers("[]")).toEqual([]);
    expect(parseTeamMembers(JSON.stringify([{ name: " Ada ", role: "Director", biography: "", photoUrl: "/team/ada.jpg" }]))[0].name).toBe("Ada");
  });

  it("rejects malformed, unnamed and unsafe profiles", () => {
    expect(() => parseTeamMembers("not json")).toThrow();
    expect(() => parseTeamMembers(JSON.stringify([{ name: " ", role: "", biography: "", photoUrl: "" }]))).toThrow();
    expect(() => parseTeamMembers(JSON.stringify([{ name: "Ada", role: "", biography: "", photoUrl: "javascript:alert(1)" }]))).toThrow();
    expect(() => parseTeamMembers(JSON.stringify([{ name: "Ada", role: "", biography: "", photoUrl: "//example.com/a.jpg" }]))).toThrow();
    expect(() => parseTeamMembers(JSON.stringify([{ name: "Ada", role: "", biography: "", photoUrl: "/\\example.com/a.jpg" }]))).toThrow();
    expect(() => parseTeamMembers(JSON.stringify([{ name: "Ada", role: "", biography: "", photoUrl: "/\n/example.com/a.jpg" }]))).toThrow();
  });
});
