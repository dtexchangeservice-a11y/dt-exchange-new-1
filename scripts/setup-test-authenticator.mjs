import { readFile, appendFile, mkdir } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import QRCode from "qrcode";
const root = new URL("../", import.meta.url);
const path = new URL(".env.test-site", root);
const config = parseEnv(await readFile(path, "utf8"));
if (config.NODE_ENV !== "development" || config.SEED_TEST_DATA !== "true")
  throw new Error("Local test profile required");
let secret = config.TEST_ADMIN_TOTP_SECRET;
if (!secret) {
  secret = Array.from(
    randomBytes(32),
    (b) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"[b & 31],
  ).join("");
  await appendFile(path, `\nTEST_ADMIN_TOTP_SECRET=${secret}\n`);
}
if (!/^[A-Z2-7]{32}$/.test(secret))
  throw new Error("Invalid local authenticator secret");
const uri = `otpauth://totp/DT%20Exchange%20Local%20Test:admin%40example.test?secret=${secret}&issuer=DT%20Exchange%20Local%20Test&algorithm=SHA1&digits=6&period=30`;
await mkdir(new URL(".data/", root), { recursive: true });
await QRCode.toFile(
  fileURLToPath(new URL(".data/test-admin-authenticator.png", root)),
  uri,
  { width: 320, margin: 3 },
);
console.log(
  "Created .data/test-admin-authenticator.png. Scan with your authenticator, then restart the local test API. Existing enrollment is preserved.",
);
