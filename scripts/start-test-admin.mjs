import { loadEnvFile } from "node:process";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
loadEnvFile(fileURLToPath(new URL("../.env.test-site", import.meta.url)));
if (
  process.env.SEED_TEST_DATA !== "true" ||
  process.env.NODE_ENV !== "development"
)
  throw new Error("Use the local test profile");
// Load configuration in-process: Next forwards CLI execArgv into NODE_OPTIONS,
// where Node does not allow --env-file.
const child = spawn(
  process.execPath,
  [
    fileURLToPath(
      new URL("../node_modules/next/dist/bin/next", import.meta.url),
    ),
    "dev",
    "admin",
    "--hostname",
    "127.0.0.1",
    "--port",
    "3000",
  ],
  {
    cwd: fileURLToPath(new URL("../", import.meta.url)),
    env: process.env,
    stdio: "inherit",
  },
);
child.on("exit", (code) => {
  process.exitCode = code ?? 1;
});
