import { DrugUsageModel } from "../../models/DrugUsage.model.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";
import { query } from "../../models/database/connection.js";

async function idleInTransactionCount(): Promise<number> {
	const result = await query(
		`SELECT COUNT(*)::int AS count FROM pg_stat_activity WHERE usename = current_user AND state = 'idle in transaction'`
	);
	return result.rows[0].count;
}

describe("DrugUsageModel", () => {
	let drugUsageModel: DrugUsageModel;
	let insertedData: TestData;

	beforeAll(() => {
		expect(process.env.NODE_ENV).toBe("test");
	});

	beforeEach(async () => {
		drugUsageModel = new DrugUsageModel();
		await dbHelper.clearDatabase();
		insertedData = await dbHelper.seedDatabase();
	});

	describe("getAllDrugUsages", () => {
		it("should return all drug usages with details", async () => {
			const result = await drugUsageModel.getAllDrugUsages();

			expect(Array.isArray(result)).toBeTrue();
			expect(result.length).toBeGreaterThan(0);
			expect(result[0]).toEqual(
				jasmine.objectContaining({
					usage_id: jasmine.any(Number),
					drug_name: jasmine.any(String),
					patient_name: jasmine.any(String),
					unit_conversion: jasmine.any(Object),
					frequency: jasmine.any(Object)
				})
			);
		});

		it("should order by patient name and drug name", async () => {
			const result = await drugUsageModel.getAllDrugUsages();

			// Check patient name ordering
			for (let i = 1; i < result.length; i++) {
				if (result[i - 1].patient_name === result[i].patient_name) {
					// For same patient, check drug name ordering
					expect(
						result[i - 1].drug_name.localeCompare(
							result[i].drug_name
						)
					).toBeLessThanOrEqual(0);
				} else {
					expect(
						result[i - 1].patient_name.localeCompare(
							result[i].patient_name
						)
					).toBeLessThanOrEqual(0);
				}
			}
		});
	});

	describe("getDrugUsageById", () => {
		it("should return drug usage with full details", async () => {
			const result = await drugUsageModel.getDrugUsageById(
				insertedData.drugUsages.continuous.usage_id
			);

			expect(result).not.toBeNull();
			expect(result?.drug_name).toBeDefined();
			expect(result?.patient_name).toBeDefined();
			expect(result?.unit_conversion).toBeDefined();
			expect(result?.frequency).toBeDefined();
			expect(result?.is_obligatory_continuous).toBeDefined();
		});

		it("should return null for non-existent usage", async () => {
			const result = await drugUsageModel.getDrugUsageById(999);
			expect(result).toBeNull();
		});
	});

	describe("createDrugUsage", () => {
		it("should reject a fractional quantity and leave the shipment unchanged", async () => {
			// Current contract: quantity is a smaller-unit integer; a
			// fractional larger-unit value (0.1) reaches the integer
			// columns and is rejected by Postgres inside the transaction.
			const shipment =
				insertedData.drugShipments.paracetamolMainWarehouse;
			const usageData = {
				patient_id: insertedData.patients.johnPatient.patient_id,
				drug_id: insertedData.drugCards.paracetamol.drug_id,
				patient_history_id:
					insertedData.patientHistories.johnPatient.patient_history_id,
				shipment_id: shipment.shipment_id,
				quantity: 0.1,
				price: 100.0
			};

			await expectAsync(
				drugUsageModel.createDrugUsage(
					usageData,
					insertedData.users.admin.user_id
				)
			).toBeRejectedWithError(/invalid input syntax for type integer/);

			const after = await query(
				"SELECT quantity FROM DrugShipment WHERE shipment_id = $1",
				[shipment.shipment_id]
			);
			expect(after.rows[0].quantity).toBe(shipment.quantity);
			expect(await idleInTransactionCount()).toBe(0);
		});

		it("should reject invalid shipment for drug", async () => {
			const usageData = {
				patient_id: insertedData.patients.johnPatient.patient_id,
				drug_id: insertedData.drugCards.paracetamol.drug_id,
				patient_history_id:
					insertedData.patientHistories.johnPatient.patient_history_id,
				shipment_id: insertedData.drugShipments.insulinEmergencyWarehouse.shipment_id, // Shipment for different drug
				quantity: 1,
				price: 100.0
			};

			await expectAsync(
				drugUsageModel.createDrugUsage(
					usageData,
					insertedData.users.admin.user_id
				)
			).toBeRejectedWithError("Invalid shipment for this drug");
		});

		it("should reject non-existent drug", async () => {
			const usageData = {
				patient_id: insertedData.patients.johnPatient.patient_id,
				drug_id: 999,
				patient_history_id:
					insertedData.patientHistories.johnPatient.patient_history_id,
				shipment_id: insertedData.drugShipments.paracetamolMainWarehouse.shipment_id,
				quantity: 1,
				price: 100.0
			};

			await expectAsync(
				drugUsageModel.createDrugUsage(
					usageData,
					insertedData.users.admin.user_id
				)
			).toBeRejectedWithError("Drug not found");
		});

		it("should reject non-existent patient", async () => {
			const usageData = {
				patient_id: 999,
				drug_id: insertedData.drugCards.paracetamol.drug_id,
				patient_history_id:
					insertedData.patientHistories.johnPatient.patient_history_id,
				shipment_id: insertedData.drugShipments.paracetamolMainWarehouse.shipment_id,
				quantity: 1,
				price: 100.0
			};

			await expectAsync(
				drugUsageModel.createDrugUsage(
					usageData,
					insertedData.users.admin.user_id
				)
			).toBeRejectedWithError("Patient not found");
		});

		it("should reject insufficient stock", async () => {
			const usageData = {
				patient_id: insertedData.patients.johnPatient.patient_id,
				drug_id: insertedData.drugCards.paracetamol.drug_id,
				patient_history_id:
					insertedData.patientHistories.johnPatient.patient_history_id,
				shipment_id: insertedData.drugShipments.paracetamolMainWarehouse.shipment_id,
				quantity: 999999, // Very large quantity
				price: 100.0
			};

			await expectAsync(
				drugUsageModel.createDrugUsage(
					usageData,
					insertedData.users.admin.user_id
				)
			).toBeRejectedWithError("Insufficient quantity in selected shipment");
		});

		it("should leave shipment quantity unchanged on insufficient stock", async () => {
			const shipmentId = insertedData.drugShipments.paracetamolMainWarehouse.shipment_id;
			const readQuantity = async () =>
				Number(
					(
						await query(
							"SELECT quantity FROM DrugShipment WHERE shipment_id = $1",
							[shipmentId]
						)
					).rows[0].quantity
				);
			const before = await readQuantity();

			await expectAsync(
				drugUsageModel.createDrugUsage(
					{
						patient_id: insertedData.patients.johnPatient.patient_id,
						drug_id: insertedData.drugCards.paracetamol.drug_id,
						patient_history_id:
							insertedData.patientHistories.johnPatient.patient_history_id,
						shipment_id: shipmentId,
						quantity: 999999,
						price: 100.0
					},
					insertedData.users.admin.user_id
				)
			).toBeRejectedWithError("Insufficient quantity in selected shipment");

			expect(await readQuantity()).toBe(before);
			expect(await idleInTransactionCount()).toBe(0);
		});
	});

	describe("updateDrugUsage", () => {
		it("should update remaining quantity", async () => {
			const updateData = {
				usage_id: insertedData.drugUsages.continuous.usage_id,
				remaining_quantity: 5
			};

			const result = await drugUsageModel.updateDrugUsage(updateData);

			expect(result.remaining_quantity).toBe(
				updateData.remaining_quantity
			);
		});

		it("should update last administered time", async () => {
			const lastAdministered = new Date();
			const updateData = {
				usage_id: insertedData.drugUsages.continuous.usage_id,
				last_administered: lastAdministered
			};

			const result = await drugUsageModel.updateDrugUsage(updateData);

			expect(new Date(result.last_administered!).getTime()).toBe(
				lastAdministered.getTime()
			);
		});

		it("should reject negative remaining quantity", async () => {
			const updateData = {
				usage_id: insertedData.drugUsages.continuous.usage_id,
				remaining_quantity: -1
			};

			await expectAsync(
				drugUsageModel.updateDrugUsage(updateData)
			).toBeRejectedWithError("Remaining quantity cannot be negative");
		});

		it("should reject non-existent usage", async () => {
			const updateData = {
				usage_id: 999,
				remaining_quantity: 5
			};

			await expectAsync(
				drugUsageModel.updateDrugUsage(updateData)
			).toBeRejectedWithError("Drug usage not found");
		});

		it("should return existing usage without leaking when no fields are provided", async () => {
			const result = await drugUsageModel.updateDrugUsage({
				usage_id: insertedData.drugUsages.continuous.usage_id
			});
			expect(result.usage_id).toBe(insertedData.drugUsages.continuous.usage_id);
			expect(await idleInTransactionCount()).toBe(0);
		});
	});

	describe("getPendingAdministrations", () => {
		it("should return pending administrations", async () => {
			const result = await drugUsageModel.getPendingAdministrations();

			expect(Array.isArray(result)).toBeTrue();
			result.forEach((administration) => {
				expect(administration.remaining_quantity).toBeGreaterThan(0);
				expect(administration.is_obligatory_continuous).toBeTrue();
				expect(administration.next_administration).toBeDefined();
			});
		});

		it("should order by next administration time", async () => {
			const result = await drugUsageModel.getPendingAdministrations();

			for (let i = 1; i < result.length; i++) {
				expect(
					new Date(result[i - 1].next_administration).getTime()
				).toBeLessThanOrEqual(
					new Date(result[i].next_administration).getTime()
				);
			}
		});

		it("should only include active usages", async () => {
			const result = await drugUsageModel.getPendingAdministrations();

			expect(result.every((r) => r.remaining_quantity > 0)).toBeTrue();
		});
	});

	describe("getDrugUsageHistory", () => {
		it("should return all usage history when no filters provided", async () => {
			const result = await drugUsageModel.getDrugUsageHistory();

			expect(Array.isArray(result)).toBeTrue();
			expect(result.length).toBeGreaterThan(0);
			expect(result[0]).toEqual(
				jasmine.objectContaining({
					initial_quantity: jasmine.any(Number),
					remaining_quantity: jasmine.any(Number),
					is_active: jasmine.any(Boolean)
				})
			);
		});

		it("should filter by patient", async () => {
			const result = await drugUsageModel.getDrugUsageHistory(
				insertedData.patients.johnPatient.patient_id
			);

			expect(
				result.every(
					(r) => r.patient_id === insertedData.patients.johnPatient.patient_id
				)
			).toBeTrue();
		});

		it("should filter by drug", async () => {
			const result = await drugUsageModel.getDrugUsageHistory(
				undefined,
				insertedData.drugCards.paracetamol.drug_id
			);

			expect(
				result.every((r) => r.drug_id === insertedData.drugCards.paracetamol.drug_id)
			).toBeTrue();
		});

		it("should order by start date descending", async () => {
			const result = await drugUsageModel.getDrugUsageHistory();

			for (let i = 1; i < result.length; i++) {
				expect(
					new Date(result[i - 1].start_date).getTime()
				).toBeGreaterThanOrEqual(
					new Date(result[i].start_date).getTime()
				);
			}
		});

		it("should correctly indicate active status", async () => {
			const result = await drugUsageModel.getDrugUsageHistory();

			result.forEach((usage) => {
				expect(usage.is_active).toBe(usage.remaining_quantity > 0);
			});
		});
	});

	describe("getAvailableShipments", () => {
		it("should return available shipments for drug", async () => {
			const result = await drugUsageModel.getAvailableShipments(
				insertedData.drugCards.paracetamol.drug_id
			);

			expect(Array.isArray(result)).toBeTrue();
			expect(result.length).toBeGreaterThan(0);
			expect(result[0]).toEqual(
				jasmine.objectContaining({
					shipment_id: jasmine.any(Number),
					warehouse_name: jasmine.any(String),
					quantity: jasmine.any(Number),
					quantity_in_larger_unit: jasmine.any(Number),
					unit_conversion: jasmine.any(Object)
				})
			);
		});

		it("should only return shipments with positive quantity", async () => {
			const result = await drugUsageModel.getAvailableShipments(
				insertedData.drugCards.paracetamol.drug_id
			);

			expect(result.every((s) => s.quantity > 0)).toBeTrue();
		});

		it("should order by expiry date", async () => {
			const result = await drugUsageModel.getAvailableShipments(
				insertedData.drugCards.paracetamol.drug_id
			);

			for (let i = 1; i < result.length; i++) {
				expect(
					new Date(result[i - 1].expiry_date).getTime()
				).toBeLessThanOrEqual(
					new Date(result[i].expiry_date).getTime()
				);
			}
		});
	});

	afterEach(async () => {
		await dbHelper.clearDatabase();
	});
});
