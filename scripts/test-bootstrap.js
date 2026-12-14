#!/usr/bin/env node
/**
 * Test-database bootstrap: apply all pending migrations (up only) to the
 * test database named by DB_NAME_TEST, then exit. jasmine never runs here.
 *
 * Safety guard: this script exists to be chained into `npm test`, so it
 * hard-refuses unless the resolved DB_NAME_TEST looks like a disposable
 * test database (`hms_test`, any `*_test` / `*_scratch` name, or any name
 * containing `scratch`). It never runs down/reset.
 *
 * Usage:
 *   node scripts/test-bootstrap.js
 *   npm run test:bootstrap
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

// Repo root resolved from this file's URL — never depend on cwd.
const rootDir = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"..",
);

// `.env`: `src/app/.env` first (mirrors connection.ts / db-migrate.js),
// else repo-root `.env` (fallback). dotenv does not override already-set
// vars, so an explicit shell DB_NAME_TEST wins over the file.
const appEnvPath = path.join(rootDir, "src", "app", ".env");
const rootEnvPath = path.join(rootDir, ".env");
const envFilePath = existsSync(appEnvPath)
	? appEnvPath
	: existsSync(rootEnvPath)
		? rootEnvPath
		: null;
// Display path relative to the repo root, e.g. `src/app/.env` or `.env`.
// File path only — never print any loaded secret values.
const envFileDisplay = envFilePath
	? path.relative(rootDir, envFilePath).split(path.sep).join("/")
	: "none";
const dotenvResult = envFilePath
	? dotenv.config({ path: envFilePath })
	: { parsed: undefined, error: undefined };
if (dotenvResult.error) {
	console.error(
		`test-bootstrap: failed to load env file ${envFileDisplay}: ${dotenvResult.error.message}`,
	);
	process.exit(1);
}

// Resolve the target database name. Shell env wins (dotenv above does not
// override), so DB_NAME_TEST=HMS_test_scratch in the shell targets scratch.
const targetDb = (process.env.DB_NAME_TEST || "").trim();
const isAllowedTestDb =
	/^hms_test$/i.test(targetDb) ||
	/(_test|_scratch)$/i.test(targetDb) ||
	/scratch/i.test(targetDb);
if (!targetDb || !isAllowedTestDb) {
	console.error(
		`test-bootstrap: refusing to run migrations: resolved test database "${
			targetDb || "(unset DB_NAME_TEST)"
		}" does not match the allowed test-db patterns ` +
			`(/hms_test/i, /(_test|_scratch)$/i, or a name containing "scratch"). ` +
			`Set DB_NAME_TEST to the test database (e.g. HMS_test) and retry.`,
	);
	process.exit(1);
}

const migrationsDir = path.join(rootDir, "src", "app", "migrations");
const migrationsDirDisplay = path
	.relative(rootDir, migrationsDir)
	.split(path.sep)
	.join("/");

console.log(
	`test-bootstrap: NODE_ENV=${process.env.NODE_ENV ?? "(unset)"} → test database "${targetDb}" ` +
		`(migrations dir: ${migrationsDirDisplay}; env file: ${envFileDisplay})`,
);

// Spawn the existing db-migrate runner on itself (win32-safe: node + file,
// no shell, no `.cmd` shim), inheriting stdio and propagating its exit code.
const runnerPath = path.join(rootDir, "scripts", "db-migrate.js");
const result = spawnSync(
	process.execPath,
	[runnerPath, "up", "--env", "test"],
	{
		stdio: "inherit",
		env: process.env,
		cwd: rootDir,
	},
);

if (result.error) {
	console.error(`test-bootstrap: failed to spawn db-migrate: ${result.error.message}`);
	process.exit(1);
}

// Propagate the child's exit code (null on signal -> nonzero).
process.exit(result.status ?? 1);
