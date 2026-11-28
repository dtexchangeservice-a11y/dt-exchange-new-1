import "reflect-metadata";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { CryptoService } from "../dist/common/crypto.service.js";
import { DatabaseService } from "../dist/common/database.service.js";
import { ManualService } from "../dist/modules/manual/manual.service.js";
import { QuotesService } from "../dist/modules/orders/quotes.service.js";
import { OrdersService } from "../dist/modules/orders/orders.service.js";
import { SupportService } from "../dist/modules/support/support.service.js";
import { seedPhase3 } from "./seed-phase3.mjs";
import { seedPhase4 } from "./seed-phase4.mjs";
import { seedPhase5 } from "./seed-phase5.mjs";
import { seedPhase6 } from "./seed-phase6.mjs";

export const testAccounts = {
  admin: {
    id: "71000000-0000-4000-8000-000000000001",
    email: "admin@example.test",
    password: "TestAdmin-Only-2026!",
  },
  customer: {
    id: "71000000-0000-4000-8000-000000000002",
    email: "customer@example.test",
    mobile: "+919000000001",
    password: "TestCustomer-Only-2026!",
  },
};
const bankId = "71000000-0000-4000-8000-000000000003";
export function assertTestSeed(s = process.env) {
  if (
    !["development", "test"].includes(s.NODE_ENV) ||
    s.SEED_TEST_DATA !== "true" ||
    [s.APP_ENV, s.DEPLOYMENT_ENV].some(
      (v) => v && !["development", "test"].includes(v),
    )
  )
    throw new Error(
      "Local test seed requires explicit development/test opt-in",
    );
  const u = new URL(s.DATABASE_URL);
  if (
    !["postgres:", "postgresql:"].includes(u.protocol) ||
    !["127.0.0.1", "localhost", "[::1]"].includes(u.hostname) ||
    u.pathname !== "/dt_exchange_test"
  )
    throw new Error("Use the loopback dt_exchange_test database only");
  for (const [key, value] of Object.entries({
    OTP_PROVIDER: "dev",
    VERIFICATION_PROVIDER: "mock",
    RATE_PROVIDER: "mock",
    TRON_PROVIDER: "mock",
    TRON_NETWORK: "tron-mock",
    CUSTODY_PROVIDER: "mock",
    PAYOUT_PROVIDER: "mock",
    MANUAL_DEPOSIT_REVIEW: "true",
    MANUAL_PAYOUT: "true",
    AUTOMATED_BLOCKCHAIN_CREDIT: "false",
    AUTOMATED_PAYOUT: "false",
    TRANSACTIONS_ENABLED: "true",
    PAYOUTS_ENABLED: "true",
    MANUAL_COLLECTION_ADDRESS: "DT-MOCK-COLLECTION",
  })) {
    if (s[key] !== value) throw new Error(`Test seed requires ${key}=${value}`);
  }
  if (
    s.PUBLIC_TEST_MODE === "true" ||
    (s.PRIVATE_BETA_MODE && s.PRIVATE_BETA_MODE !== "false")
  )
    throw new Error("Use the dedicated local test profile");
}

// Steps retain their results so reruns never reset passwords, balances or operator actions.
export async function seedTestSite(app) {
  assertTestSeed();
  const totpSecret = process.env.TEST_ADMIN_TOTP_SECRET;
  if (!/^[A-Z2-7]{32}$/.test(totpSecret ?? ""))
    throw new Error(
      "Run node scripts/setup-test-authenticator.mjs before starting the local test API",
    );
  const db = app.get(DatabaseService),
    crypto = app.get(CryptoService);
  const { admin, customer } = testAccounts;
  const initialized = (
    await db.query(
      "SELECT value FROM system_settings WHERE key='local_test_seed_v1'",
    )
  ).rows[0];
  if (!initialized) {
    await db.transaction(async (tx) => {
      if (
        (
          await tx.query(
            "SELECT id FROM users UNION ALL SELECT id FROM admin_users LIMIT 1",
          )
        ).rows.length
      )
        throw new Error("Initial test seed requires an empty account database");
      await tx.query(
        await readFile(
          new URL("../seeds/001_reference.sql", import.meta.url),
          "utf8",
        ),
      );
      await seedPhase3(tx);
      await seedPhase4(tx);
      await seedPhase5(tx);
      await seedPhase6(tx);
      await tx.query(
        "INSERT INTO admin_users(id,email_lookup_hash,email_ciphertext,password_hash,status) VALUES($1,$2,$3,$4,'active')",
        [
          admin.id,
          crypto.digest(admin.email, "email"),
          crypto.encrypt(admin.email, "admin-email:" + admin.id),
          await crypto.password(admin.password),
        ],
      );
      await tx.query(
        "INSERT INTO admin_user_roles(admin_user_id,role_id) SELECT $1,id FROM admin_roles WHERE name='OWNER_ADMIN'",
        [admin.id],
      );
      await tx.query(
        "INSERT INTO users(id,email_ciphertext,email_lookup_hash,mobile_ciphertext,mobile_lookup_hash,password_hash,status,verification_status,email_verified_at,mobile_verified_at,terms_version,terms_accepted_at) VALUES($1,$2,$3,$4,$5,$6,'active','verified',now(),now(),'local-test-v1',now())",
        [
          customer.id,
          crypto.encrypt(customer.email, customer.id + ":email"),
          crypto.digest(customer.email),
          crypto.encrypt(customer.mobile, customer.id + ":mobile"),
          crypto.digest(customer.mobile),
          await crypto.password(customer.password),
        ],
      );
      await tx.query(
        "INSERT INTO user_profiles(user_id,full_name_ciphertext) VALUES($1,$2)",
        [
          customer.id,
          crypto.encrypt("TEST Customer — Simulation", customer.id + ":name"),
        ],
      );
      await tx.query(
        "INSERT INTO bank_accounts(id,user_id,holder_name_ciphertext,account_number_ciphertext,account_fingerprint,last_four,ifsc,bank_name,verification_status,is_default) VALUES($1,$2,$3,$4,$5,'0000','TEST0000000','TEST BANK - NO REAL TRANSFERS','verified',true)",
        [
          bankId,
          customer.id,
          crypto.encrypt("TEST Customer", bankId + ":holder"),
          crypto.encrypt("000000000000", bankId + ":number"),
          crypto.digest("000000000000:TEST0000000", "bank"),
        ],
      );
      await tx.query(
        "INSERT INTO system_settings(key,value) VALUES('manual_deposit_policy',$1) ON CONFLICT(key) DO NOTHING",
        [
          JSON.stringify({
            minimumDeposit: "100",
            dailyDepositLimit: "20000",
            monthlyDepositLimit: null,
            monthlyLimitEnabled: false,
          }),
        ],
      );
      await tx.query(
        "UPDATE system_settings SET value=value || $1::jsonb WHERE key='owner_public_config'",
        [
          JSON.stringify({
            announcement: "LOCAL TEST SITE — simulated USDT and INR only",
            informationalText:
              "Synthetic accounts, rates, bank details and receipts. Do not send real funds.",
            contactEmail: "support@example.test",
            downloadVisible: false,
          }),
        ],
      );
      await tx.query(
        "INSERT INTO audit_logs(actor_type,actor_id,action,entity_type,entity_id,request_id,sanitized_changes) VALUES('service','local-test-seed','test.seed.accounts','settings','local_test_seed_v1',gen_random_uuid(),'{\"simulation\":true}')",
      );
      await tx.query(
        "INSERT INTO system_settings(key,value) VALUES('local_test_seed_v1','{}')",
      );
    });
  }
  // Detect a changed encryption configuration before creating additional fixtures.
  const existing = (
    await db.query("SELECT email_ciphertext FROM users WHERE id=$1", [
      customer.id,
    ])
  ).rows[0];
  if (
    !existing ||
    crypto.decrypt(existing.email_ciphertext, customer.id + ":email") !==
      customer.email
  )
    throw new Error("Test seed identity or encryption keys changed");
  await db.transaction(async (tx) => {
    const row = (
      await tx.query(
        "SELECT totp_secret_ciphertext FROM admin_users WHERE id=$1 FOR UPDATE",
        [admin.id],
      )
    ).rows[0];
    if (!row) throw new Error("Local test administrator missing");
    if (row.totp_secret_ciphertext) {
      if (
        crypto.decrypt(row.totp_secret_ciphertext, "admin-totp:" + admin.id) !==
        totpSecret
      )
        throw new Error(
          "Local authenticator configuration does not match existing enrollment",
        );
      return;
    }
    await tx.query(
      "UPDATE admin_users SET totp_secret_ciphertext=$2 WHERE id=$1",
      [admin.id, crypto.encrypt(totpSecret, "admin-totp:" + admin.id)],
    );
    await tx.query(
      "UPDATE admin_sessions SET revoked_at=now() WHERE admin_user_id=$1 AND revoked_at IS NULL",
      [admin.id],
    );
    await tx.query(
      "INSERT INTO audit_logs(actor_type,actor_id,action,entity_type,entity_id,request_id,sanitized_changes) VALUES('service','local-test-seed','test.admin.totp_enrolled','admin',$1,gen_random_uuid(),'{\"simulation\":true}')",
      [admin.id],
    );
  });
  async function step(name, fn) {
    const key = "local_test_seed_v1." + name;
    const prior = (
      await db.query("SELECT value FROM system_settings WHERE key=$1", [key])
    ).rows[0];
    if (prior) return prior.value;
    const result = await fn();
    await db.query("INSERT INTO system_settings(key,value) VALUES($1,$2)", [
      key,
      JSON.stringify(result),
    ]);
    return result;
  }
  const manual = app.get(ManualService);
  await step("manual-rate", async () => {
    await db.query(
      "INSERT INTO rate_policies(version,mode,manual_rate,margin_bps,minimum_sell,maximum_sell,daily_limit,monthly_limit,quote_expiry_seconds,maximum_rate_age_seconds,fee_id,effective_from) SELECT 2,'manual',100,0,10,5000,20000,100000,90,120,id,now() FROM fees WHERE version=1 ON CONFLICT(version) DO NOTHING",
    );
    return { rate: "100.00", simulation: true };
  });
  const image = await readFile(
    new URL("../../mobile/assets/test/synthetic-receipt.png", import.meta.url),
  );
  const proof = await step("proof", () =>
    manual.upload(
      customer.id,
      false,
      { buffer: image, mimetype: "image/png" },
      "proof",
    ),
  );
  const deposit = await step("deposit", () =>
    manual.submit(
      customer.id,
      {
        amountUsdt: "1000",
        network: "TRC20",
        txHash: "a".repeat(64),
        proofId: proof.id,
        note: "LOCAL TEST: simulated opening deposit",
      },
      "71000000-0000-4000-8000-000000000010",
    ),
  );
  await step("credit", async () => {
    const status = (
      await db.query("SELECT status FROM manual_deposit_requests WHERE id=$1", [
        deposit.id,
      ])
    ).rows[0].status;
    if (status === "CREDITED") return { done: true };
    await manual.review(admin.id, deposit.id, {
      action: "start",
      note: "LOCAL TEST: reviewing synthetic evidence",
    });
    return manual.review(admin.id, deposit.id, {
      action: "approve",
      note: "LOCAL TEST: simulated chain confirmation only",
      verifiedAmount: "1000",
      txHash: "a".repeat(64),
      receiver: "DT-MOCK-COLLECTION",
      contract: "DT-MOCK-USDT-CONTRACT",
      sender: "DT-MOCK-SENDER",
      blockNumber: "1000",
      blockHash: "b".repeat(64),
      confirmations: 20,
      transactionTime: new Date().toISOString(),
      chainSucceeded: true,
    });
  });
  await step("pending-deposit", () =>
    manual.submit(
      customer.id,
      {
        amountUsdt: "250",
        network: "TRC20",
        txHash: "c".repeat(64),
        proofId: proof.id,
        note: "LOCAL TEST: pending review for operator practice",
      },
      "71000000-0000-4000-8000-000000000011",
    ),
  );
  await step("rejected-deposit", async () => {
    const d = await manual.submit(
      customer.id,
      {
        amountUsdt: "100",
        network: "TRC20",
        txHash: "d".repeat(64),
        proofId: proof.id,
        note: "LOCAL TEST: rejected evidence example",
      },
      "71000000-0000-4000-8000-000000000012",
    );
    return manual.review(admin.id, d.id, {
      action: "reject",
      note: "LOCAL TEST: intentionally rejected sample evidence",
    });
  });
  for (const [index, amount] of ["100", "50"].entries()) {
    await step("order-" + index, async () => {
      const key = "local-test-seed-order-" + index;
      const prior = (
        await db.query(
          "SELECT response_ciphertext FROM idempotency_keys WHERE actor_id=$1 AND scope='sell.order' AND key=$2 AND status='completed'",
          [customer.id, key],
        )
      ).rows[0];
      if (prior)
        return JSON.parse(
          crypto.decrypt(
            prior.response_ciphertext,
            `idempotency:${customer.id}:sell.order:${key}`,
          ),
        );
      const q = await app
        .get(QuotesService)
        .create(
          customer.id,
          { amountUsdt: amount, bankAccountId: bankId },
          randomUUID(),
        );
      return app
        .get(OrdersService)
        .create(
          customer.id,
          { quoteId: q.quoteId, bankAccountId: bankId },
          key,
        );
    });
  }
  const completedOrder = (
    await db.query(
      "SELECT value FROM system_settings WHERE key='local_test_seed_v1.order-0'",
    )
  ).rows[0].value;
  const receipt = await step("receipt", () =>
    manual.upload(
      admin.id,
      true,
      { buffer: image, mimetype: "image/png" },
      "receipt",
    ),
  );
  await step("payout-process", () =>
    manual.process(admin.id, completedOrder.orderId, {
      note: "LOCAL TEST: simulated payout processing",
    }),
  );
  await step("payout-complete", async () => {
    const p = (
      await db.query(
        "SELECT lifecycle,amount_inr_minor FROM payouts WHERE order_id=$1",
        [completedOrder.orderId],
      )
    ).rows[0];
    if (p.lifecycle === "SUCCESS") return { done: true };
    const minor = BigInt(p.amount_inr_minor);
    return manual.confirm(admin.id, completedOrder.orderId, {
      amountInr: `${minor / 100n}.${String(minor % 100n).padStart(2, "0")}`,
      utr: "LOCAL-TEST-UTR-0001",
      paidAt: new Date().toISOString(),
      bankUsed: "LOCAL TEST BANK",
      note: "LOCAL TEST: no real bank transfer took place",
      receiptId: receipt.id,
      bankTransferConfirmed: true,
    });
  });
  await step("support", () =>
    app.get(SupportService).create(
      customer.id,
      {
        category: "TECHNICAL_ISSUE",
        subject: "LOCAL TEST: help exploring the site",
        message:
          "This is a synthetic support ticket. Please test the admin reply workflow.",
      },
      "71000000-0000-4000-8000-000000000013",
    ),
  );
  return { admin: admin.email, customer: customer.email, simulation: true };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  assertTestSeed();
  if (!process.env.REDIS_URL) delete process.env.REDIS_URL;
  const { NestFactory } = await import("@nestjs/core");
  const { AppModule } = await import("../dist/app.module.js");
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
  });
  try {
    console.log(await seedTestSite(app));
  } finally {
    await app.close();
  }
}
