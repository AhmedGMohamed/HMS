import { pgPool } from "../models/database/connection.js";

/**
 * Creates the application database if it does not exist (empty).
 *
 * Schema and baseline seeds come exclusively from the db-migrate
 * migrations (`src/app/migrations/`, applied at server boot by
 * `index.ts` via `scripts/db-migrate.js up`). Nothing here applies
 * DDL — the former `initDB` mega-SQL and `ensureAdminSchema` shim
 * were deleted when boot switched to db-migrate as the single
 * source of truth.
 */
export async function createDBIfNotExists(dbName: string) {
	const result = await pgPool.query(
		`SELECT datname FROM pg_catalog.pg_database WHERE datname = '${dbName}'`
	);
	if (result.rowCount === 0) {
		console.log(`${dbName} database not found, creating it.`);
		await pgPool.query(`CREATE DATABASE "${dbName}";`);
		console.log(`created database ${dbName}`);
		return true;
	} else {
		console.log(`${dbName} database exists.`);
		return false;
	}
}
