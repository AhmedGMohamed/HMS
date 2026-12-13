#!/usr/bin/env node
/**
 * ESM runner for the (CommonJS) db-migrate CLI.
 *
 * Repo is `"type": "module"` and db-migrate is CJS, so this wrapper:
 *  - loads `.env` (db-migrate itself does not), then resolves the CLI bin
 *    via `createRequire` and spawns it as `node <bin>` (win32-safe: no
 *    shell, no `.cmd` shim);
 *  - supports `.sql` migration pairs only (never `.js` migrations).
 *
 * Usage:
 *   node scripts/db-migrate.js up [--env test]
 *   node scripts/db-migrate.js down [count]
 *   node scripts/db-migrate.js reset
 *   node scripts/db-migrate.js status
 *   node scripts/db-migrate.js create <name> --sql-file
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

// Repo root resolved from this file's URL — never depend on cwd.
const rootDir = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"..",
);

// `.env`: `src/app/.env` first (mirrors connection.ts), else repo-root
// `.env`. dotenv does not override already-set vars, so an explicit
// shell `NODE_ENV` wins.
const appEnvPath = path.join(rootDir, "src", "app", ".env");
const rootEnvPath = path.join(rootDir, ".env");
dotenv.config({ path: existsSync(appEnvPath) ? appEnvPath : rootEnvPath });

// Port defaults/normalization mirroring connection.ts: `{"ENV": ...}`
// interpolation in database.json yields strings (or undefined when unset).
process.env.DB_PORT ||= "5432";
process.env.DB_PORT_TEST ||= "5432";
for (const key of ["DB_PORT", "DB_PORT_TEST"]) {
	const parsed = Number.parseInt(process.env[key], 10);
	if (!Number.isNaN(parsed)) {
		process.env[key] = String(parsed);
	}
}

const args = process.argv.slice(2);
if (args.length === 0) {
	console.error(
		"Usage: node scripts/db-migrate.js <up|down|reset|create|status> [args...]",
	);
	console.error(
		"  e.g. node scripts/db-migrate.js create baseline --sql-file  (.sql migrations only)",
	);
	process.exit(1);
}

const [command, ...rest] = args;

// Resolve the db-migrate CLI bin through createRequire (CJS interop):
// read the `bin` field (string or object) from db-migrate's package.json.
let binPath;
try {
	const require = createRequire(import.meta.url);
	const pkgJsonPath = require.resolve("db-migrate/package.json");
	const pkg = JSON.parse(readFileSync(pkgJsonPath, "utf8"));
	const binField = pkg.bin;
	const binRel =
		typeof binField === "string"
			? binField
			: (binField?.["db-migrate"] ??
				Object.values(binField ?? {})[0]);
	if (!binRel) {
		throw new Error("db-migrate package.json has no `bin` entry");
	}
	binPath = path.join(path.dirname(pkgJsonPath), binRel);
} catch (error) {
	console.error(`Failed to resolve the db-migrate CLI bin: ${error.message}`);
	console.error("Run `npm install` first.");
	process.exit(1);
}

const configPath = path.join(rootDir, "database.json");
const migrationsDir = path.join(
	rootDir,
	"src",
	"app",
	"models",
	"database",
	"migrations",
);

// Top-level flags (--help/--version) forward verbatim to db-migrate.
const isFlagCommand = command.startsWith("-");

// Env selection: respect an explicit `--env`/`-e` in forwarded args;
// otherwise map NODE_ENV ∈ {test, dev, development} -> `test` env block,
// else the non-test env block (mirrors connection.ts). Always passing
// `--env` explicitly avoids relying on db-migrate's own default-env
// semantics. Note: db-migrate 1.9 treats a `"default"` key in
// database.json as the *name* of the default env (string), not as an
// env block (`--env default` errors "not found"), so the non-test block
// is named `dev` and `"default": "dev"` selects it by default.
const hasEnvArg = rest.some(
	(arg) =>
		arg === "--env" ||
		arg === "-e" ||
		arg.startsWith("--env=") ||
		arg.startsWith("-e="),
);
const testNodeEnvs = new Set(["test", "dev", "development"]);
const dbMigrateEnv = testNodeEnvs.has(process.env.NODE_ENV)
	? "test"
	: "dev";
const envArgs = hasEnvArg ? rest : ["--env", dbMigrateEnv, ...rest];

const childArgs = isFlagCommand
	? [binPath, command, ...rest]
	: [
			binPath,
			command,
			"--config",
			configPath,
			"--migrations-dir",
			migrationsDir,
			...envArgs,
		];

const result = spawnSync(process.execPath, childArgs, {
	stdio: "inherit",
	env: process.env,
});

if (result.error) {
	console.error(`Failed to spawn db-migrate: ${result.error.message}`);
	process.exit(1);
}

// Propagate the child's exit code (null on signal -> nonzero).
process.exit(result.status ?? 1);
