import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";

// Local simulation only. This adapter is never imported by the production API.
export async function localTestDatabase(path) {
  const database = new PGlite(path);
  await database.exec(
    "CREATE TABLE IF NOT EXISTS schema_migrations(name text PRIMARY KEY, checksum text NOT NULL)",
  );
  const dir = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(dir))
    .filter((n) => n.endsWith(".sql"))
    .sort()) {
    const sql = (await readFile(new URL(name, dir), "utf8")).replaceAll(
      "\r\n",
      "\n",
    );
    const hash = createHash("sha256").update(sql).digest("hex");
    const prior = (
      await database.query(
        "SELECT checksum FROM schema_migrations WHERE name=$1",
        [name],
      )
    ).rows[0];
    if (prior) {
      if (prior.checksum !== hash)
        throw new Error("Local test migration checksum mismatch: " + name);
      continue;
    }
    await database.transaction(async (tx) => {
      await tx.exec(sql);
      await tx.query("INSERT INTO schema_migrations VALUES($1,$2)", [
        name,
        hash,
      ]);
    });
  }
  const wrap = (tx) => ({
    query: async (sql, values = []) =>
      values.length
        ? tx.query(sql, values)
        : ((await tx.exec(sql)).at(-1) ?? { rows: [] }),
  });
  return {
    ...wrap(database),
    transaction: (fn) => database.transaction((tx) => fn(wrap(tx))),
    close: () => database.close(),
  };
}
