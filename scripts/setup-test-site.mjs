import { readFile, writeFile } from "node:fs/promises";
import { generateKeyPairSync, randomBytes } from "node:crypto";
const root = new URL("../", import.meta.url);
const keys = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});
const values = {
  TEST_ADMIN_TOTP_SECRET: Array.from(
    randomBytes(32),
    (b) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"[b & 31],
  ).join(""),
  NODE_ENV: "development",
  APP_ENV: "development",
  DEPLOYMENT_ENV: "development",
  SEED_TEST_DATA: "true",
  DATABASE_URL:
    "postgresql://dt_test:local-test-only@127.0.0.1:5432/dt_exchange_test",
  REDIS_URL: "",
  JWT_PRIVATE_KEY_B64: Buffer.from(keys.privateKey).toString("base64"),
  JWT_PUBLIC_KEY_B64: Buffer.from(keys.publicKey).toString("base64"),
  DATA_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
  LOOKUP_HASH_KEY: randomBytes(32).toString("base64"),
  OTP_HASH_KEY: randomBytes(32).toString("base64"),
  OTP_PROVIDER: "dev",
  DEV_OTP_EXPOSE: "true",
  VERIFICATION_PROVIDER: "mock",
  MOCK_VERIFICATION_DECISION: "verified",
  RATE_PROVIDER: "mock",
  MOCK_USDT_INR_RATE: "100.00000000",
  TRON_PROVIDER: "mock",
  TRON_NETWORK: "tron-mock",
  CUSTODY_PROVIDER: "mock",
  TRANSACTIONS_ENABLED: "true",
  PAYOUTS_ENABLED: "true",
  PAYOUT_PROVIDER: "mock",
  PAYOUT_BANK_COOLDOWN_SECONDS: "0",
  MANUAL_DEPOSIT_REVIEW: "true",
  MANUAL_PAYOUT: "true",
  AUTOMATED_BLOCKCHAIN_CREDIT: "false",
  AUTOMATED_PAYOUT: "false",
  MANUAL_COLLECTION_ADDRESS: "DT-MOCK-COLLECTION",
  ANDROID_UPDATE_ENFORCED: "false",
  HEALTH_REQUIRE_WORKERS: "false",
  DT_BACKEND_URL: "http://127.0.0.1:4000/api/v1",
  DT_ADMIN_ORIGIN: "http://127.0.0.1:3000",
};
let text = (await readFile(new URL(".env.example", root), "utf8")).replaceAll(
  "\r\n",
  "\n",
);
for (const [key, value] of Object.entries(values)) {
  const pattern = new RegExp(`^${key}=.*$`, "gm");
  text = pattern.test(text)
    ? text.replace(pattern, `${key}=${value}`)
    : text + `\n${key}=${value}\n`;
}
await writeFile(new URL(".env.test-site", root), text, {
  flag: "wx",
  mode: 0o600,
});
console.log(
  "Created .env.test-site. Local simulation only; existing configuration is never overwritten.",
);
