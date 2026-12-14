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

	describe("getAllMedicalSupplyUsages / getMedicalSupplyUsageById", () => {
		it("should list usages with supply and patient names and fetch by id", async () => {
			const created = await usageModel.createMedicalSupplyUsage(
				createUsageData(),
				insertedData.users.admin.user_id
			);

			const all = await usageModel.getAllMedicalSupplyUsages();
			expect(all.length).toBe(1);
			expect(all[0].supply_name).toBe("Disposable Syringe 5ml");
			expect(all[0].patient_name).toBe("John Patient");

			const byId = await usageModel.getMedicalSupplyUsageById(
				created.usage_id
			);
			expect(byId!.usage_id).toBe(created.usage_id);
			expect(byId!.supply_name).toBe("Disposable Syringe 5ml");

			expect(await usageModel.getMedicalSupplyUsageById(999999)).toBeNull();
		});
	});

	describe("getPendingAdministrations", () => {
		it("should include due obligatory usages and exclude non-obligatory ones", async () => {
			await usageModel.createMedicalSupplyUsage(
				createUsageData(),
				insertedData.users.admin.user_id
			);
			// Eye drops are not obligatory-continuous, so their usage is never pending.
			await usageModel.createMedicalSupplyUsage(
				{
					patient_id: insertedData.patients.johnPatient.patient_id,
					supply_id: insertedData.medicalSupplies.eyeDrops.supply_id,
					patient_history_id:
						insertedData.patientHistories.johnPatient.patient_history_id,
					shipment_id:
						insertedData.medicalSupplyShipments.eyeDropsEmergencyWarehouse
							.shipment_id,
					quantity: 1,
					price: 4.0
				},
				insertedData.users.admin.user_id
			);

			const pending = await usageModel.getPendingAdministrations();
			expect(pending.length).toBe(1);
			expect(pending[0].supply_name).toBe("Disposable Syringe 5ml");
			expect(pending[0].patient_name).toBe("John Patient");
			expect(pending[0].next_administration).toBeDefined();
		});
	});

	describe("getMedicalSupplyUsageHistory", () => {
		it("should return history rows with filters applied", async () => {
			await usageModel.createMedicalSupplyUsage(
				createUsageData(),
				insertedData.users.admin.user_id
			);

			const all = await usageModel.getMedicalSupplyUsageHistory({});
			expect(all.total).toBe(1);
			expect(all.rows[0].supply_name).toBe("Disposable Syringe 5ml");
			expect(all.rows[0].initial_quantity).toBe(5);
			expect(all.rows[0].remaining_quantity).toBe(5);
			expect(all.rows[0].is_active).toBeTrue();
			expect(all.rows[0].warehouse_name).toBe("Main Warehouse");
			expect(all.rows[0].unit_price).toBe("12.50");

			const byPatient = await usageModel.getMedicalSupplyUsageHistory({
				patientId: insertedData.patients.johnPatient.patient_id
			});
			expect(byPatient.total).toBe(1);

			const bySearch = await usageModel.getMedicalSupplyUsageHistory({
				search: "Bob"
			});
			expect(bySearch.total).toBe(0);
			expect(bySearch.rows).toEqual([]);
		});
	});

	describe("getUsageSummary", () => {
		it("should be zeroed with no usages", async () => {
			const summary = await usageModel.getUsageSummary();
			expect(summary).toEqual({
				totalUnitsDispensedAllTime: 0,
				totalUnitsDispensedLast30Days: 0,
				activeUsagesCount: 0,
				totalPatientsServed: 0
			});
		});

		it("should aggregate dispensed units, patients and active usages", async () => {
			await usageModel.createMedicalSupplyUsage(
				createUsageData(),
				insertedData.users.admin.user_id
			);

			const summary = await usageModel.getUsageSummary();
			expect(summary.totalUnitsDispensedAllTime).toBe(5);
			expect(summary.totalUnitsDispensedLast30Days).toBe(5);
			expect(summary.activeUsagesCount).toBe(1);
			expect(summary.totalPatientsServed).toBe(1);
		});
	});

	describe("getAvailableShipments", () => {
		it("should return in-stock shipments for the supply with warehouse joined", async () => {
			const shipments = await usageModel.getAvailableShipments(
				insertedData.medicalSupplies.disposableSyringe.supply_id
			);

			expect(shipments.length).toBe(1);
			expect(shipments[0].warehouse_name).toBe("Main Warehouse");
			expect(shipments[0].quantity).toBe(200);
			expect(shipments[0].prices).toBeNull();
		});
	});
});
