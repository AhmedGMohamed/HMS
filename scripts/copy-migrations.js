#!/usr/bin/env node
/**
 * Copies the db-migrate migrations from `src/app/migrations` to the
 * compiled server output at `dist-electron/app/migrations` (including
 * `sqls/` and the `{"type":"commonjs"}` marker package.json files), so
 * `scripts/db-migrate.js` can run migrations from the deployed layout.
 *
 * Plain Node (no dependencies); idempotent — the destination directory
 * is removed and freshly copied on every run. Wired into `build:app`
 * after the server `tsc` step.
 */
import { cpSync, existsSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Repo root resolved from this file's URL — never depend on cwd.
const rootDir = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"..",
);

const srcDir = path.join(rootDir, "src", "app", "migrations");
const destDir = path.join(rootDir, "dist-electron", "app", "migrations");

if (!existsSync(srcDir)) {
	console.error(
		`copy-migrations: source directory not found: ${path.relative(rootDir, srcDir).split(path.sep).join("/")}`,
	);
	process.exit(1);
}

rmSync(destDir, { recursive: true, force: true });
cpSync(srcDir, destDir, { recursive: true });

const display = (p) => path.relative(rootDir, p).split(path.sep).join("/");
console.log(`copy-migrations: copied ${display(srcDir)} -> ${display(destDir)}`);
