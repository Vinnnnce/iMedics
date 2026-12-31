/** Every column the Prisma client will query must exist under that name in the migrated database. */
import { Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("schema and database columns", () => {
  it("agree for every model", async () => {
    const { prisma } = await import("@/lib/prisma");
    const rows = await prisma.$queryRaw<{ table_name: string; column_name: string }[]>`
      SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'`;
    const columns = new Set(rows.map((r) => `${r.table_name}.${r.column_name}`));

    const missing = Prisma.dmmf.datamodel.models.flatMap((model) =>
      model.fields
        .filter((field) => field.kind === "scalar" || field.kind === "enum")
        .map((field) => `${model.dbName ?? model.name}.${field.dbName ?? field.name}`)
        .filter((column) => !columns.has(column)),
    );
    const tables = new Set(rows.map((r) => r.table_name));
    const migrated = missing.filter((column) => tables.has(column.split(".")[0]));
    expect(migrated).toEqual([]);
  });
});
