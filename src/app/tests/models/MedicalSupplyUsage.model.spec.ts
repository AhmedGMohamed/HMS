import { MedicalSupplyUsageModel } from "../../models/MedicalSupplyUsage.model.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";
import { query } from "../../models/database/connection.js";

async function idleInTransactionCount(): Promise<number> {
	const result = await query(
		`SELECT COUNT(*)::int AS count FROM pg_stat_activity WHERE usename = current_user AND state = 'idle in transaction'`
	);
	return result.rows[0].count;
}

describe("MedicalSupplyUsageModel", () => {
	let insertedData: TestData;
	const usageModel = new MedicalSupplyUsageModel();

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

	const shipmentQuantity = async (shipmentId: number): Promise<number> => {
		const result = await query(
			`SELECT quantity FROM MedicalSupplyShipment WHERE shipment_id = $1`,
			[shipmentId]
		);
		return Number(result.rows[0].quantity);
	};

	const createUsageData = () => ({
		patient_id: insertedData.patients.johnPatient.patient_id,
		supply_id: insertedData.medicalSupplies.disposableSyringe.supply_id,
		patient_history_id: insertedData.patientHistories.johnPatient.patient_history_id,
		shipment_id: insertedData.medicalSupplyShipments.syringeMainWarehouse.shipment_id,
		quantity: 5,
		price: 12.5
	});

	describe("createMedicalSupplyUsage", () => {
		it("should decrement shipment quantity and create the usage", async () => {
			const shipmentId = insertedData.medicalSupplyShipments.syringeMainWarehouse.shipment_id;
			const before = await shipmentQuantity(shipmentId);

			const result = await usageModel.createMedicalSupplyUsage(
				createUsageData(),
				insertedData.users.admin.user_id
			);

			expect(result.usage_id).toBeGreaterThan(0);
			expect(await shipmentQuantity(shipmentId)).toBe(before - 5);
		});

		it("should reject insufficient quantity without changing stock or leaking", async () => {
			const shipmentId = insertedData.medicalSupplyShipments.syringeMainWarehouse.shipment_id;
			const before = await shipmentQuantity(shipmentId);

			await expectAsync(
				usageModel.createMedicalSupplyUsage(
					{ ...createUsageData(), quantity: 999999 },
					insertedData.users.admin.user_id
				)
			).toBeRejectedWithError("Insufficient quantity in selected shipment");

			expect(await shipmentQuantity(shipmentId)).toBe(before);
			expect(await idleInTransactionCount()).toBe(0);
		});
	});

	describe("updateMedicalSupplyUsage", () => {
		it("should return existing usage and not leak when no fields are provided", async () => {
			const created = await usageModel.createMedicalSupplyUsage(
				{ ...createUsageData(), quantity: 3 },
				insertedData.users.admin.user_id
			);

			const result = await usageModel.updateMedicalSupplyUsage({
				usage_id: created.usage_id
			});

			expect(result.usage_id).toBe(created.usage_id);
			expect(await idleInTransactionCount()).toBe(0);
		});

		it("should reject negative remaining quantity without changes or leaks", async () => {
			const created = await usageModel.createMedicalSupplyUsage(
				{ ...createUsageData(), quantity: 3 },
				insertedData.users.admin.user_id
			);

			await expectAsync(
				usageModel.updateMedicalSupplyUsage({
					usage_id: created.usage_id,
					remaining_quantity: -1
				})
			).toBeRejectedWithError("Remaining quantity cannot be negative");

			const after = await usageModel.getMedicalSupplyUsageById(created.usage_id);
			expect(Number(after.remaining_quantity)).toBe(
				Number(created.remaining_quantity)
			);
			expect(await idleInTransactionCount()).toBe(0);
		});
	});
});
