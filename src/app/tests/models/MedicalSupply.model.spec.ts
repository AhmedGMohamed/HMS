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

	describe("getAllMedicalSupplies", () => {
		it("should return seeded supplies ordered by name with a stable total", async () => {
			const { rows, total } = await supplyModel.getAllMedicalSupplies();

			expect(total).toBe(2);
			expect(rows.map((r) => r.name)).toEqual([
				"Disposable Syringe 5ml",
				"Eye Drops 10ml"
			]);
		});

		it("should filter by search text", async () => {
			const { rows, total } = await supplyModel.getAllMedicalSupplies({
				q: "Eye",
				limit: 1,
				offset: 0
			});

			expect(total).toBe(1);
			expect(rows.length).toBe(1);
			expect(rows[0].name).toBe("Eye Drops 10ml");
		});
	});

	describe("getMedicalSupplyById", () => {
		it("should return a seeded supply and null for unknown ids", async () => {
			const found = await supplyModel.getMedicalSupplyById(
				insertedData.medicalSupplies.eyeDrops.supply_id
			);
			expect(found).not.toBeNull();
			expect(found!.name).toBe("Eye Drops 10ml");
			expect(found!.manufacturer).toBe("Alcon");

			expect(await supplyModel.getMedicalSupplyById(999999)).toBeNull();
		});
	});

	describe("createMedicalSupply", () => {
		it("should create and persist a supply with all fields", async () => {
			const created = await supplyModel.createMedicalSupply(
				{
					name: "Probe Gauze",
					manufacturer: "ProbeCo",
					provider: "MediSupply",
					is_obligatory_continuous: true,
					sale_quantity: 10,
					frequency: "6 hours",
					min_stock_alert: 15
				},
				insertedData.users.admin.user_id
			);

			expect(created.supply_id).toBeGreaterThan(0);
			expect(created.name).toBe("Probe Gauze");
			const persisted = await supplyModel.getMedicalSupplyById(
				created.supply_id
			);
			expect(persisted!.manufacturer).toBe("ProbeCo");
			expect(persisted!.min_stock_alert).toBe(15);
		});

		it("should reject a duplicate name case-insensitively", async () => {
			await supplyModel.createMedicalSupply(
				{ name: "Probe Gauze", is_obligatory_continuous: false, sale_quantity: 1 },
				insertedData.users.admin.user_id
			);

			await expectAsync(
				supplyModel.createMedicalSupply(
					{ name: "probe gauze", is_obligatory_continuous: false, sale_quantity: 1 },
					insertedData.users.admin.user_id
				)
			).toBeRejectedWithError("Medical supply name already exists");
		});
	});

	describe("updateMedicalSupply", () => {
		it("should update provided fields and persist them", async () => {
			const supplyId = insertedData.medicalSupplies.disposableSyringe.supply_id;

			const updated = await supplyModel.updateMedicalSupply({
				supply_id: supplyId,
				sale_quantity: 99,
				min_stock_alert: 300
			});

			expect(updated.sale_quantity).toBe(99);
			expect(updated.min_stock_alert).toBe(300);
			const persisted = await supplyModel.getMedicalSupplyById(supplyId);
			expect(persisted!.sale_quantity).toBe(99);
		});

		it("should reject an unknown supply id", async () => {
			await expectAsync(
				supplyModel.updateMedicalSupply({ supply_id: 999999, name: "x" })
			).toBeRejectedWithError("Medical supply not found");
		});

		it("should reject renaming to an existing supply name", async () => {
			await expectAsync(
				supplyModel.updateMedicalSupply({
					supply_id: insertedData.medicalSupplies.disposableSyringe.supply_id,
					name: "Eye Drops 10ml"
				})
			).toBeRejectedWithError("Medical supply name already exists");
		});
	});

	describe("searchMedicalSupplies / getMedicalSupplySuggestions", () => {
		it("should find supplies by partial name", async () => {
			const eye = await supplyModel.searchMedicalSupplies("Eye");
			expect(eye.map((r) => r.name)).toEqual(["Eye Drops 10ml"]);
			const syringe = await supplyModel.searchMedicalSupplies("syringe");
			expect(syringe.map((r) => r.name)).toEqual([
				"Disposable Syringe 5ml"
			]);
		});

		it("should suggest supplies by prefix", async () => {
			const suggestions = await supplyModel.getMedicalSupplySuggestions("Di");
			expect(suggestions.map((r) => r.name)).toEqual([
				"Disposable Syringe 5ml"
			]);
		});
	});

	describe("getLowStockSupplies", () => {
		it("should be empty for seeded supplies and list a supply once its alert exceeds stock", async () => {
			expect(await supplyModel.getLowStockSupplies()).toEqual([]);

			await supplyModel.updateMedicalSupply({
				supply_id: insertedData.medicalSupplies.disposableSyringe.supply_id,
				min_stock_alert: 300
			});

			const rows = await supplyModel.getLowStockSupplies();
			expect(rows.length).toBe(1);
			expect(rows[0].name).toBe("Disposable Syringe 5ml");
			expect(rows[0].min_stock_alert).toBe(300);
			expect(Number(rows[0].total_quantity)).toBe(200);
		});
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
