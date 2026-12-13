import { MedicalSupplyModel } from "../../models/MedicalSupply.model.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";
import { query } from "../../models/database/connection.js";

async function idleInTransactionCount(): Promise<number> {
	const result = await query(
		`SELECT COUNT(*)::int AS count FROM pg_stat_activity WHERE usename = current_user AND state = 'idle in transaction'`
	);
	return result.rows[0].count;
}

describe("MedicalSupplyModel", () => {
	let insertedData: TestData;
	const supplyModel = new MedicalSupplyModel();

	beforeAll(() => {
		if (process.env.NODE_ENV !== "test") {
			throw new Error("Tests should only run in the test environment");
		}
	});

	beforeEach(async () => {
		await dbHelper.clearDatabase();
		insertedData = await dbHelper.seedDatabase();
	});

	afterAll(async () => {
		await dbHelper.clearDatabase();
	});

	describe("deleteMedicalSupply", () => {
		it("should delete a freshly created supply", async () => {
			await supplyModel.createMedicalSupply(
				{
					name: "Temp Supply For Delete",
					is_obligatory_continuous: false,
					sale_quantity: 1
				},
				insertedData.users.admin.user_id
			);

			const createdResult = await query(
				`SELECT supply_id FROM MedicalSupply WHERE name = $1`,
				["Temp Supply For Delete"]
			);
			const supplyId = createdResult.rows[0].supply_id;

			await supplyModel.deleteMedicalSupply(supplyId);

			expect(await supplyModel.getMedicalSupplyById(supplyId)).toBeNull();
		});

		it("should reject deleting a supply with shipments without leaking", async () => {
			const supplyId = insertedData.medicalSupplies.disposableSyringe.supply_id;

			await expectAsync(
				supplyModel.deleteMedicalSupply(supplyId)
			).toBeRejectedWithError(
				"Cannot delete medical supply with existing shipments"
			);

			expect(await idleInTransactionCount()).toBe(0);
			const stillThere = await supplyModel.getMedicalSupplyById(supplyId);
			expect(stillThere?.supply_id).toBe(supplyId);
		});
	});
});
