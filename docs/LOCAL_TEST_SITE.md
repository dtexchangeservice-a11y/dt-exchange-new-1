# Local test site

This profile runs the real API and admin against a persistent embedded PGlite database. All money, addresses, evidence and bank details are synthetic. No external PostgreSQL, Redis, SMS provider or financial worker is required. It is not a production deployment or a substitute for PostgreSQL concurrency testing.

From the repository root, with Node 24 and npm:

```sh
npm ci
npm run test:site:setup
node scripts/setup-test-authenticator.mjs
npm run test:site:api
```

In a second terminal:

```sh
npm run test:site:admin
```

In this Windows checkout, Node is available but npm is not on PATH. Dependencies have already been installed. You can also start directly with:

```sh
node node_modules/typescript/bin/tsc -p backend/tsconfig.json
node --env-file=.env.test-site backend/scripts/start-test-site.mjs
# Second terminal:
node scripts/start-test-admin.mjs
```

For npm commands here, substitute `node .tools/npm/package/bin/npm-cli.js` for `npm`.

Setup creates `.env.test-site` once and refuses to overwrite it. The API applies the existing migrations and seeds `.data/test-site` on startup. Keep that environment file with this database: changing its encryption keys prevents access to existing accounts and evidence. Both paths are ignored by Git. Stop either server with Ctrl+C; restart with the same commands to retain data.

| Login | Email | Password |
|---|---|---|
| Admin / owner | `admin@example.test` | `TestAdmin-Only-2026!` |
| Customer | `customer@example.test` | `TestCustomer-Only-2026!` |

- Admin: http://127.0.0.1:3000/dashboard
- Public website: http://127.0.0.1:3000/site
- API: http://127.0.0.1:4000/api/v1
- Customer mobile number: `+919000000001`. Use the customer login in Flutter or `POST /auth/login` with `contact`, `password`, and `deviceId`; the Next.js site is the website/admin, not a customer wallet web client.
- Admin login requires a six-digit authenticator code. Run `node scripts/setup-test-authenticator.mjs`, then scan `.data/test-admin-authenticator.png` in Google Authenticator, Microsoft Authenticator, or another TOTP app. Select the account named **DT Exchange Local Test: admin@example.test**. Codes change every 30 seconds; a successfully used code cannot be reused. For sensitive actions, use a fresh code or sign in again when requested.
- Existing test databases enroll on the next API restart. Enrollment revokes older admin sessions. The secret stays in the ignored `.env.test-site` and is encrypted in the database; the QR image is also ignored. Re-running setup preserves the existing secret and generates the same enrollment QR. Do not replace the secret to reset an existing enrollment.
- Development OTP responses include `developmentOtp`; no SMS is sent.

## Fixtures

Owner admin permissions; active customer; encrypted test bank; a 1,000 USDT credited deposit; 250 USDT awaiting review; 100 USDT rejected; a 100 USDT completed sale with private synthetic receipt and `LOCAL-TEST-UTR-0001`; a 50 USDT sale awaiting payout; 850 USDT remaining wallet balance; manual rate ₹100 with the existing 0.5% sale fee; minimum deposit 100; daily deposit limit 20,000; FAQs, support ticket, notifications, audit trail, and a visible local-test announcement. Downloads remain unavailable because no signed APK is supplied. Referral reference rules are seeded but campaigns remain disabled.

Run the seed repeatedly without resetting passwords, recrediting deposits, duplicating orders or overwriting subsequent operator actions. Initialization refuses a database with pre-existing accounts unless this seed's initialization marker exists. Interrupted fixture creation can be resumed by restarting. Run only one seed process at a time.

## Optional real local PostgreSQL

The same seed supports an isolated loopback database named exactly `dt_exchange_test`. Set its actual credentials in `.env.test-site`, migrate it, and seed:

```sh
node --env-file=.env.test-site backend/scripts/migrate.mjs
npm run db:seed:test
```

This path requires PostgreSQL and applies only to that database. The `test:site:api` command always uses embedded PGlite; use the ordinary backend launcher with the test environment for PostgreSQL. Remove the empty `REDIS_URL` entry before using the ordinary launcher; configure local Redis if testing workers.

## Verification

```sh
npm run build --workspace @dt/backend
node --test backend/test/test-site-seed.test.mjs
npm run test --workspace @dt/admin
```

The seed test checks actual HTTP admin/customer login, protected admin access, balanced journals, expected order states and balance, repeated seeding, and rejection of production/remote/provider configurations.
