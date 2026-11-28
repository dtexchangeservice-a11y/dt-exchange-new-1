import { test } from "node:test";
import assert from "node:assert/strict";
import { allowedPublicBackend } from "../src/lib/public-configuration";
test("local public data requires explicit development seed profile", () => {
  const before = {
    NODE_ENV: process.env.NODE_ENV,
    SEED_TEST_DATA: process.env.SEED_TEST_DATA,
  };
  try {
    Object.assign(process.env, {
      NODE_ENV: "development",
      SEED_TEST_DATA: "true",
    });
    assert.equal(allowedPublicBackend("http://127.0.0.1:4000/api/v1"), true);
    assert.equal(allowedPublicBackend("https://other.example/api/v1"), false);
    Object.assign(process.env, { NODE_ENV: "production" });
    assert.equal(allowedPublicBackend("http://127.0.0.1:4000/api/v1"), false);
    assert.equal(
      allowedPublicBackend("https://api.dtexchange.app/api/v1"),
      true,
    );
    Object.assign(process.env, {
      NODE_ENV: "development",
      SEED_TEST_DATA: "false",
    });
    assert.equal(allowedPublicBackend("http://127.0.0.1:4000/api/v1"), false);
  } finally {
    for (const [key, value] of Object.entries(before))
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
  }
});
