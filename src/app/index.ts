import path from "path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "url";
import { createDBIfNotExists } from "./utils/setUpDatabase.js";
import dotenv from "dotenv";
import overridePgDate from "./utils/pgDateOverride.js";
import EmployeePaymentCron from "./cron/employeePaymentCron.js";
import PatientAutoRenewalCron from "./cron/patientAutoRenewalCron.js";
import { createApp } from "./app.js";
import { ensureUploadsDir } from "./utils/uploads.js";

export const __filename = fileURLToPath(import.meta.url);
export const __dirname = path.dirname(__filename);

overridePgDate();
dotenv.config({
	path: path.join(__dirname, ".env")
});

await createDBIfNotExists(process.env.DB_NAME as string || "HMS");

// Apply pending db-migrate migrations (fail-fast): the wrapper loads
// the same env files itself (shell wins) and picks the env block from
// NODE_ENV exactly like connection.ts, so no env plumbing is needed
// beyond inheriting process.env. In a deployed repo-root-shaped
// bundle its src -> dist-electron/app/migrations fallback makes this
// work from the compiled tree too (src/app and dist-electron/app are
// both two levels below the repo root, hence the ../../scripts path).
const migrateResult = spawnSync(
	process.execPath,
	[path.join(__dirname, "../../scripts/db-migrate.js"), "up"],
	{ stdio: "inherit", env: process.env }
);
if (migrateResult.error || migrateResult.status !== 0) {
	console.error(
		`FATAL: database migrations failed (status=${
			migrateResult.status ?? "null"
		}${
			migrateResult.error ? `, error=${migrateResult.error.message}` : ""
		}); refusing to start.`,
	);
	process.exit(1);
}

try {
	ensureUploadsDir();
} catch (error) {
	// Boot must not hard-fail on the uploads dir: the upload code path
	// re-ensures it and returns 500 if it cannot.
	console.error("Failed to create uploads directory at boot:", error);
}

const app = createApp();

try {
	PatientAutoRenewalCron.start();
	EmployeePaymentCron.start();
} catch (error) {
	console.error("Error starting cron jobs: ", error);
}

app.listen(process.env.PORT, () => {
	console.log(`Server started on port ${process.env.PORT}`);
});
