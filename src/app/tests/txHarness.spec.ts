import { query, withTransaction } from "../models/database/connection.js";
import { dbHelper } from "./helpers/db.helper.js";

const MUTATED_SERVICE_NAME = "HMS_TX_MUTATED_SERVICE";
const MARKER_1 = "HMS_TX_MARKER_1";
const MARKER_2 = "HMS_TX_MARKER_2";
const INSERT_SERVICE_SQL =
	"INSERT INTO Service (name, auto_renew, auto_add_on_admission, service_type) VALUES ($1, false, false, 'once') RETURNING service_id";

describe("tx harness (transaction-per-test)", () => {
	it("mutates seed data and survives a failed inner transaction", async () => {
		const data = await dbHelper.seedDatabase();
		const roomService = data.services.roomService;
		// Sarah Insurance is the only seeded patient with no dependent rows
		// (history/bills/active services cover John and Bob only), so she is
		// the one deletable by id under the FK constraints.
		const sarah = data.patients.sarahInsurance;

		await query("UPDATE Service SET name = $1 WHERE service_id = $2", [
			MUTATED_SERVICE_NAME,
			roomService.service_id
		]);
		await query("DELETE FROM Patient WHERE patient_id = $1", [
			sarah.patient_id
		]);
		const marker1 = await query(INSERT_SERVICE_SQL, [MARKER_1]);
		expect(marker1.rows.length).toBe(1);

		// Failed inner transaction: the savepoint rollback must undo the
		// second marker and leave the outer transaction usable.
		await expectAsync(
			withTransaction(async (client) => {
				await client.query(INSERT_SERVICE_SQL, [MARKER_2]);
				throw new Error("deliberate tx harness failure");
			})
		).toBeRejected();

		// Follow-up query still succeeds (no aborted-transaction 25P02).
		const followUp = await query("SELECT 1 AS ok");
		expect(followUp.rows.length).toBe(1);

		const renamed = await query(
			"SELECT name FROM Service WHERE service_id = $1",
			[roomService.service_id]
		);
		expect(renamed.rows[0].name).toBe(MUTATED_SERVICE_NAME);

		const deleted = await query(
			"SELECT patient_id FROM Patient WHERE patient_id = $1",
			[sarah.patient_id]
		);
		expect(deleted.rows.length).toBe(0);

		const markers = await query(
			"SELECT name FROM Service WHERE name = ANY($1::text[])",
			[[MARKER_1, MARKER_2]]
		);
		expect(markers.rows.map((r) => r.name)).toEqual([MARKER_1]);
	});

	it("sees pristine committed base seed", async () => {
		const data = await dbHelper.seedDatabase();

		const count = await query(
			"SELECT COUNT(*)::int AS total FROM Service"
		);
		expect(count.rows[0].total).toBe(data.services.all.length);

		const markers = await query(
			"SELECT name FROM Service WHERE name = ANY($1::text[])",
			[[MARKER_1, MARKER_2]]
		);
		expect(markers.rows.length).toBe(0);

		const room = await query(
			"SELECT name FROM Service WHERE service_id = $1",
			[data.services.roomService.service_id]
		);
		expect(room.rows[0].name).toBe(data.services.roomService.name);

		const sarah = data.patients.sarahInsurance;
		const patient = await query(
			"SELECT name, gender, phone, payment_type, insurance_card_id FROM Patient WHERE patient_id = $1",
			[sarah.patient_id]
		);
		expect(patient.rows.length).toBe(1);
		expect(patient.rows[0].name).toBe(sarah.name);
		expect(patient.rows[0].gender).toBe(sarah.gender);
		expect(patient.rows[0].phone).toBe(sarah.phone);
		expect(patient.rows[0].payment_type).toBe(sarah.payment_type);
		expect(patient.rows[0].insurance_card_id).toBe(
			sarah.insurance_card_id
		);
	});
});
