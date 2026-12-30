import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? sources(join(dir, entry.name)) : /\.tsx?$/.test(entry.name) && !entry.name.includes(".test.") ? [join(dir, entry.name)] : [],
  );

describe("apiClient paths", () => {
  it("never repeats the /api prefix the client adds itself", () => {
    const offenders = sources("src").filter((file) => /apiClient\.\w+(<[^(]*>)?\(\s*[`"']\/api\//.test(readFileSync(file, "utf8")));
    expect(offenders).toEqual([]);
  });
});
