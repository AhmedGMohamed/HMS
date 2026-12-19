import pool, {
	isHarnessDelegating,
	query,
	runWithHarnessSuspended,
	withTransaction
} from "../models/database/connection.js";

/**
 * Production-branch coverage for the connection layer.
 *
 * Once every spec runs harness-engaged, `query()`'s pooled autocommit path
 * and `withTransaction()`'s pool.connect + BEGIN/COMMIT/ROLLBACK path would
 * lose all coverage (engaged mode delegates to the harness client /
 * savepoints instead — that path is owned by txHarness.spec.ts and the
 * existing withTransaction tests). This spec is the ONLY spec allowed to
 * call `runWithHarnessSuspended` or to import connection.ts's default
 * `pool` export: each test suspends the harness so the production branches
 * run for real, against a *different* physical connection than the probe.
 *
 * Zero residue: every committed row this spec writes is a `Service` row
 * deleted by id in a `finally` (still suspended), and table counts must
 * return to the baseline captured in `beforeAll`. The FK-violating rows
 * are `ServicePrice` inserts with a nonexistent `service_id` (-1); they
 * never commit, but the ServicePrice count is asserted too. Suspension
 * windows stay ms-scale: the harness transaction idles in the background
 * while suspended and the test pool kills idle-in-transaction sessions
 * after 15s. No DDL, no scratch tables.
 */

const INSERT_SERVICE_SQL =
	"INSERT INTO Service (name, auto_renew, auto_add_on_admission, service_type) VALUES ($1, false, false, 'once') RETURNING service_id";
// ServicePrice.service_id REFERENCES Service(service_id) — the genuine
// Postgres FK pair used for the real 23503 rollback tests
// (migrations/sqls/20261213170706-create-table-service-price-up.sql).
const INSERT_BAD_SERVICE_PRICE_SQL =
	"INSERT INTO ServicePrice (service_id, pricelist_id, price) VALUES ($1, $2, 1)";
const NONEXISTENT_SERVICE_ID = -1;

const NAME_A = "HMS_PROD_T_A";
const NAME_B = "HMS_PROD_T_B";
const NAME_C = "HMS_PROD_T_C";
const NAME_D1 = "HMS_PROD_T_D_1";
const NAME_D2 = "HMS_PROD_T_D_2";

describe("connection production branches (harness suspended)", () => {
	// Captured in suite beforeAll, which runs before the first root
	// beforeEach begins a test transaction: the harness is disengaged at
	// that point, so these plain query() reads are production-path reads
	// of the committed seed.
	let baselineServiceCount = -1;
	let baselineServicePriceCount = -1;
	let seededPriceListId = -1;

	// Ids of Service rows this spec may have committed (production path).
	// The valid row inside a rolled-back transaction is tracked too:
	// deleting it after the probe-absence assertion is a harmless no-op
	// when rollback worked, and real cleanup if it did not.
	const committedServiceIds: number[] = [];

	async function assertCountsEqualBaseline(): Promise<void> {
		const serviceCount = await query(
			"SELECT COUNT(*)::int AS total FROM Service"
		);
		expect(serviceCount.rows[0].total).toBe(baselineServiceCount);
		const servicePriceCount = await query(
			"SELECT COUNT(*)::int AS total FROM ServicePrice"
		);
		expect(servicePriceCount.rows[0].total).toBe(baselineServicePriceCount);
	}

	async function deleteTrackedServicesAndAssertBaseline(): Promise<void> {
		for (const serviceId of committedServiceIds) {
			await query("DELETE FROM Service WHERE service_id = $1", [serviceId]);
		}
		await assertCountsEqualBaseline();
	}

	beforeAll(async () => {
		const serviceCount = await query(
			"SELECT COUNT(*)::int AS total FROM Service"
		);
		baselineServiceCount = serviceCount.rows[0].total;
		const servicePriceCount = await query(
			"SELECT COUNT(*)::int AS total FROM ServicePrice"
		);
		baselineServicePriceCount = servicePriceCount.rows[0].total;
		// An existing pricelist makes the FK insert fail on service_id
		// alone (a missing pricelist would fail the other FK instead).
		const priceList = await query(
			"SELECT pricelist_id FROM PriceList ORDER BY pricelist_id LIMIT 1"
		);
		if (priceList.rows.length !== 1) {
			throw new Error(
				"connection.production.spec: no seeded PriceList row for the FK test"
			);
		}
		seededPriceListId = priceList.rows[0].pricelist_id;
	});

	afterEach(async () => {
		// Belt-and-braces sweep: root afterEach (harness rollback) has not
		// run yet, so the harness is still engaged here.
		await runWithHarnessSuspended(async () => {
			await deleteTrackedServicesAndAssertBaseline();
		});
		committedServiceIds.length = 0;
	});

	it("T-A query() production autocommit is visible to a probe connection", async () => {
		await runWithHarnessSuspended(async () => {
			// Probe opened FIRST and held across the write, so the pool must
			// serve the production write from a different physical
			// connection (LIFO reuse would otherwise make "another
			// connection" non-guaranteed).
			const probe = await pool.connect();
			try {
				const inserted = await query(INSERT_SERVICE_SQL, [NAME_A]);
				const serviceId = inserted.rows[0].service_id as number;
				committedServiceIds.push(serviceId);

				// The probe sees the row only if the pooled write committed
				// (autocommit) — not open-transaction visibility.
				const seen = await probe.query(
					"SELECT service_id, name FROM Service WHERE service_id = $1",
					[serviceId]
				);
				expect(seen.rows.length).toBe(1);
				expect(seen.rows[0].name).toBe(NAME_A);
			} finally {
				try {
					await deleteTrackedServicesAndAssertBaseline();
				} finally {
					probe.release();
				}
			}
		});
	});

	it("T-B withTransaction() production path commits and the probe sees the row", async () => {
		await runWithHarnessSuspended(async () => {
			const probe = await pool.connect();
			try {
				let serviceId = -1;
				await withTransaction(async (client) => {
					const inserted = await client.query(INSERT_SERVICE_SQL, [
						NAME_B
					]);
					serviceId = inserted.rows[0].service_id as number;
					committedServiceIds.push(serviceId);
				});
				expect(serviceId).toBeGreaterThan(0);

				// After COMMIT resolves, the held probe connection sees the row.
				const seen = await probe.query(
					"SELECT service_id, name FROM Service WHERE service_id = $1",
					[serviceId]
				);
				expect(seen.rows.length).toBe(1);
				expect(seen.rows[0].name).toBe(NAME_B);

				// Production pool is healthy after the transaction.
				const followUp = await query("SELECT 1 AS ok");
				expect(followUp.rows.length).toBe(1);
			} finally {
				try {
					await deleteTrackedServicesAndAssertBaseline();
				} finally {
					probe.release();
				}
			}
		});
	});

	it("T-C withTransaction() rolls back on a real Postgres FK error (23503)", async () => {
		await runWithHarnessSuspended(async () => {
			const probe = await pool.connect();
			try {
				let serviceId = -1;
				let caught: unknown;
				try {
					await withTransaction(async (client) => {
						const inserted = await client.query(INSERT_SERVICE_SQL, [
							NAME_C
						]);
						serviceId = inserted.rows[0].service_id as number;
						committedServiceIds.push(serviceId);
						// Genuine constraint violation (Postgres 23503), not a
						// JS throw: service_id -1 references no Service row.
						await client.query(INSERT_BAD_SERVICE_PRICE_SQL, [
							NONEXISTENT_SERVICE_ID,
							seededPriceListId
						]);
					});
				} catch (error) {
					caught = error;
				}

				// (a) The rejection is the real FK error, not any JS error.
				const code = (caught as { code?: string } | undefined)?.code;
				expect(code).toBe("23503");
				expect(serviceId).toBeGreaterThan(0);

				// (b) The valid insert inside the aborted transaction is gone.
				const seen = await probe.query(
					"SELECT service_id FROM Service WHERE service_id = $1",
					[serviceId]
				);
				expect(seen.rows.length).toBe(0);

				// (c) Production ROLLBACK reset the session (no 25P02) and
				// returned it healthy to the pool.
				const followUp = await query("SELECT 1 AS ok");
				expect(followUp.rows.length).toBe(1);
			} finally {
				try {
					await deleteTrackedServicesAndAssertBaseline();
				} finally {
					probe.release();
				}
			}
		});
	});

	it("T-D sequential withTransaction() calls are independent (commit survives a later rollback)", async () => {
		await runWithHarnessSuspended(async () => {
			const probe = await pool.connect();
			try {
				// tx1 commits row1 on its own production connection.
				let firstId = -1;
				await withTransaction(async (client) => {
					const inserted = await client.query(INSERT_SERVICE_SQL, [
						NAME_D1
					]);
					firstId = inserted.rows[0].service_id as number;
					committedServiceIds.push(firstId);
				});
				expect(firstId).toBeGreaterThan(0);

				// tx2 inserts row2, then hits the same real FK error: its
				// rollback must not reach back into tx1's committed row.
				let secondId = -1;
				let caught: unknown;
				try {
					await withTransaction(async (client) => {
						const inserted = await client.query(INSERT_SERVICE_SQL, [
							NAME_D2
						]);
						secondId = inserted.rows[0].service_id as number;
						committedServiceIds.push(secondId);
						await client.query(INSERT_BAD_SERVICE_PRICE_SQL, [
							NONEXISTENT_SERVICE_ID,
							seededPriceListId
						]);
					});
				} catch (error) {
					caught = error;
				}
				const code = (caught as { code?: string } | undefined)?.code;
				expect(code).toBe("23503");
				expect(secondId).toBeGreaterThan(0);

				const firstSeen = await probe.query(
					"SELECT service_id FROM Service WHERE service_id = $1",
					[firstId]
				);
				expect(firstSeen.rows.length).toBe(1);
				const secondSeen = await probe.query(
					"SELECT service_id FROM Service WHERE service_id = $1",
					[secondId]
				);
				expect(secondSeen.rows.length).toBe(0);
			} finally {
				try {
					await deleteTrackedServicesAndAssertBaseline();
				} finally {
					probe.release();
				}
			}
		});
	});

	it("T-E nested suspension: inner unwind leaves the outer scope suspended", async () => {
		// Root beforeEach has engaged the harness for this test, so
		// delegation is on until a suspension scope opens. No DB writes:
		// this pins only the suspension depth counter's nesting semantics.
		expect(isHarnessDelegating()).toBe(true);
		await runWithHarnessSuspended(async () => {
			expect(isHarnessDelegating()).toBe(false);
			await runWithHarnessSuspended(async () => {
				expect(isHarnessDelegating()).toBe(false);
			});
			// Inner scope unwound, outer scope still active: delegation
			// must remain off until the outer scope unwinds too. (With a
			// boolean flag, the inner finally would wrongly re-enable it.)
			expect(isHarnessDelegating()).toBe(false);
		});
		expect(isHarnessDelegating()).toBe(true);
	});
});
