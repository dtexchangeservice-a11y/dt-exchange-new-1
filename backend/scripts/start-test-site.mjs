import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { assertTestSeed, seedTestSite } from "./seed-test-site.mjs";
import { localTestDatabase } from "./local-test-database.mjs";
import { DatabaseService } from "../dist/common/database.service.js";

assertTestSeed();
if (!["127.0.0.1", "localhost", "::1"].includes(process.env.HOST))
  throw new Error("Local test API must bind to loopback");
// The URL was validated above. No external database or Redis connection is made.
const configuredUrl = process.env.DATABASE_URL;
delete process.env.DATABASE_URL;
delete process.env.REDIS_URL;
const path = new URL("../../.data/test-site/", import.meta.url);
await mkdir(path, { recursive: true });
const db = await localTestDatabase(fileURLToPath(path));
DatabaseService.prototype.query = function (sql, params) {
  return db.query(sql, params);
};
DatabaseService.prototype.transaction = function (fn) {
  return db.transaction(fn);
};
const { createApp } = await import("../dist/main.js");
const app = await createApp();
await app.init();
process.env.DATABASE_URL = configuredUrl;
try {
  await seedTestSite(app);
  await app.listen(Number(process.env.PORT ?? 4000), process.env.HOST);
  console.log(
    "LOCAL TEST API: http://127.0.0.1:4000/api/v1 — synthetic funds only.",
  );
} catch (error) {
  await app.close();
  await db.close();
  throw error;
}
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, async () => {
    await app.close();
    await db.close();
    process.exit(0);
  });
