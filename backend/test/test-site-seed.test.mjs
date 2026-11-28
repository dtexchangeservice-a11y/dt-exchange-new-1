import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, generateKeyPairSync } from "node:crypto";
const keys = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});
Object.assign(process.env, {
  TEST_ADMIN_TOTP_SECRET: "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP",
  NODE_ENV: "test",
  APP_ENV: "development",
  DEPLOYMENT_ENV: "development",
  SEED_TEST_DATA: "true",
  DATABASE_URL: "postgresql://test:test@127.0.0.1:5432/dt_exchange_test",
  OTP_PROVIDER: "dev",
  DEV_OTP_EXPOSE: "true",
  VERIFICATION_PROVIDER: "mock",
  MOCK_VERIFICATION_DECISION: "verified",
  RATE_PROVIDER: "mock",
  MOCK_USDT_INR_RATE: "100.00000000",
  TRON_PROVIDER: "mock",
  TRON_NETWORK: "tron-mock",
  TRON_REQUIRED_CONFIRMATIONS: "20",
  CUSTODY_PROVIDER: "mock",
  PAYOUT_PROVIDER: "mock",
  TRANSACTIONS_ENABLED: "true",
  PAYOUTS_ENABLED: "true",
  PAYOUT_BANK_COOLDOWN_SECONDS: "0",
  MANUAL_DEPOSIT_REVIEW: "true",
  MANUAL_PAYOUT: "true",
  AUTOMATED_BLOCKCHAIN_CREDIT: "false",
  AUTOMATED_PAYOUT: "false",
  MANUAL_COLLECTION_ADDRESS: "DT-MOCK-COLLECTION",
  JWT_PRIVATE_KEY_B64: Buffer.from(keys.privateKey).toString("base64"),
  JWT_PUBLIC_KEY_B64: Buffer.from(keys.publicKey).toString("base64"),
  DATA_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
  LOOKUP_HASH_KEY: randomBytes(32).toString("base64"),
  OTP_HASH_KEY: randomBytes(32).toString("base64"),
});
delete process.env.REDIS_URL;
const { assertTestSeed, seedTestSite, testAccounts } =
  await import("../scripts/seed-test-site.mjs");
const { localTestDatabase } =
  await import("../scripts/local-test-database.mjs");
const { DatabaseService } = await import("../dist/common/database.service.js");

test("test seed refuses production, remote databases and real providers", () => {
  assert.doesNotThrow(() => assertTestSeed());
  for (const changes of [
    { NODE_ENV: "production" },
    { APP_ENV: "production" },
    { DEPLOYMENT_ENV: "staging" },
    { SEED_TEST_DATA: "false" },
    { DATABASE_URL: "postgresql://test:test@remote.example/dt_exchange_test" },
    { DATABASE_URL: "postgresql://test:test@localhost/dt_exchange" },
    { TRON_PROVIDER: "tron-http" },
    { OTP_PROVIDER: "blacksms" },
  ])
    assert.throws(() => assertTestSeed({ ...process.env, ...changes }));
});
test("seed supports real HTTP logins and ledger-backed workflows; repeat preserves data", async () => {
  const db = await localTestDatabase();
  const url = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  DatabaseService.prototype.query = function (sql, args) {
    return db.query(sql, args);
  };
  DatabaseService.prototype.transaction = function (fn) {
    return db.transaction(fn);
  };
  const { createApp } = await import("../dist/main.js");
  const app = await createApp();
  app.useLogger(false);
  await app.init();
  process.env.DATABASE_URL = url;
  try {
    await seedTestSite(app);
    await app.listen(0, "127.0.0.1");
    const base = (await app.getUrl()) + "/api/v1";
    async function call(path, body, token) {
      const r = await fetch(base + path, {
        method: body ? "POST" : "GET",
        headers: {
          "content-type": "application/json",
          ...(token ? { authorization: "Bearer " + token } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return { status: r.status, data: await r.json() };
    }
    const { totp } = await import("../dist/modules/admin/admin.module.js");
    const code = totp(
      process.env.TEST_ADMIN_TOTP_SECRET,
      Math.floor(Date.now() / 30000),
    );
    const credentials = {
      email: testAccounts.admin.email,
      password: testAccounts.admin.password,
    };
    assert.equal((await call("/admin/login", credentials)).status, 401);
    assert.equal(
      (
        await call("/admin/login", {
          ...credentials,
          code: code === "000000" ? "111111" : "000000",
        })
      ).status,
      401,
    );
    const admin = await call("/admin/login", {
      email: testAccounts.admin.email,
      password: testAccounts.admin.password,
      code,
    });
    assert.equal(admin.status, 201, JSON.stringify(admin.data));
    assert.equal(
      (await call("/admin/login", { ...credentials, code })).status,
      401,
    );
    const customer = await call("/auth/login", {
      contact: testAccounts.customer.email,
      password: testAccounts.customer.password,
      deviceId: "local-seed-test",
    });
    assert.equal(customer.status, 201, JSON.stringify(customer.data));
    assert.equal(
      (await call("/admin/owner/dashboard", null, admin.data.accessToken))
        .status,
      200,
    );
    assert.equal(
      (await call("/wallet", null, customer.data.accessToken)).status,
      200,
    );
    assert.equal(
      (await call("/admin/manual/deposits", null, customer.data.accessToken))
        .status,
      401,
    );
    assert.equal(
      (await db.query("SELECT * FROM ledger_integrity_issues")).rows.length,
      0,
    );
    const balance = (
      await db.query(
        "SELECT b.balance::text FROM ledger_balances b JOIN ledger_accounts a ON a.id=b.account_id WHERE a.user_id=$1 AND a.asset_symbol='USDT' AND a.bucket='available'",
        [testAccounts.customer.id],
      )
    ).rows[0];
    assert.equal(Number(balance.balance), 850);
    assert.equal(
      (await db.query("SELECT id FROM sell_orders WHERE status='completed'"))
        .rows.length,
      1,
    );
    assert.equal(
      (
        await db.query(
          "SELECT id FROM sell_orders WHERE status='payout_pending'",
        )
      ).rows.length,
      1,
    );
    const before = (
      await db.query("SELECT count(*)::int n FROM ledger_journals")
    ).rows[0].n;
    const enrollment = (
      await db.query(
        "SELECT totp_secret_ciphertext,last_totp_step FROM admin_users WHERE id=$1",
        [testAccounts.admin.id],
      )
    ).rows[0];
    await seedTestSite(app);
    assert.deepEqual(
      (
        await db.query(
          "SELECT totp_secret_ciphertext,last_totp_step FROM admin_users WHERE id=$1",
          [testAccounts.admin.id],
        )
      ).rows[0],
      enrollment,
    );
    assert.equal(
      (await db.query("SELECT count(*)::int n FROM ledger_journals")).rows[0].n,
      before,
    );
    assert.equal((await db.query("SELECT id FROM users")).rows.length, 1);
    assert.equal(
      (await db.query("SELECT id FROM manual_deposit_requests")).rows.length,
      3,
    );
    assert.equal(
      (await db.query("SELECT id FROM support_tickets")).rows.length,
      1,
    );
  } finally {
    await app.close();
    await db.close();
  }
});
