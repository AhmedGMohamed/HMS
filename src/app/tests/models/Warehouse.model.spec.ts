import warehouseModel from "../../models/Warehouse.model.js";
import { query } from "../../models/database/connection.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";

(process.env.NODE_ENV === "test" ? describe : xdescribe)("WarehouseModel", () => {
	let insertedData: TestData;

	beforeEach(async () => {
		await dbHelper.clearDatabase();
		insertedData = await dbHelper.seedDatabase();
	});

	describe("getAllWarehouses", () => {
		it("should return seeded warehouses with drug-shipment stats ordered by name", async () => {
			const rows = await warehouseModel.getAllWarehouses();

			expect(rows.length).toBe(2);
			expect(rows.map((r) => r.name)).toEqual([
				"Emergency Storage",
				"Main Warehouse"
			]);
			const main = rows.find(
				(r) =>
					r.warehouse_id ===
					insertedData.warehouses.mainWarehouse.warehouse_id
			)!;
			expect(Number(main.total_shipments)).toBe(1);
			expect(Number(main.total_drugs)).toBe(1);
			expect(Number(main.total_stock_value)).toBeCloseTo(5, 2); // 10 * 0.50
			// Additive metric: syringe shipment lives in Main Warehouse.
			expect(Number(main.total_medical_supply_shipments)).toBe(1);
			const emergency = rows.find(
				(r) =>
					r.warehouse_id ===
					insertedData.warehouses.emergencyStorage.warehouse_id
			)!;
			expect(Number(emergency.total_shipments)).toBe(2);
			expect(Number(emergency.total_drugs)).toBe(2);
			expect(Number(emergency.total_stock_value)).toBeCloseTo(12500.75, 2); // 500*25 + 1*0.75
			// Additive metric: eye-drops shipment lives in Emergency Storage.
			expect(Number(emergency.total_medical_supply_shipments)).toBe(1);
		});

		it("does not fan out total_stock_value across medical-supply shipments", async () => {
			const probe = await warehouseModel.createWarehouse({
				name: "Fanout Probe Warehouse",
				location: "Lab"
			});
			const insertDrug = async (quantity: number, buyPrice: number) => {
				await query(
					`INSERT INTO DrugShipment (
						drug_id, warehouse_id, buy_quantity, quantity, buy_price, expiry_date, created_by_user_id
					) VALUES ($1, $2, $3, $3, $4, CURRENT_DATE + INTERVAL '1 year', $5)`,
					[
						insertedData.drugCards.paracetamol.drug_id,
						probe.warehouse_id,
						quantity,
						buyPrice,
						insertedData.users.admin.user_id
					]
				);
			};
			const insertSupply = async () => {
				await query(
					`INSERT INTO MedicalSupplyShipment (
						supply_id, warehouse_id, buy_quantity, quantity, buy_price, expiry_date, created_by_user_id
					) VALUES ($1, $2, 4, 4, 9.99, CURRENT_DATE + INTERVAL '1 year', $3)`,
					[
						insertedData.medicalSupplies.disposableSyringe.supply_id,
						probe.warehouse_id,
						insertedData.users.admin.user_id
					]
				);
			};
			await insertDrug(10, 2.0); // 20.00
			await insertDrug(3, 7.5); // 22.50 — drug-only sum 42.50
			await insertSupply();
			await insertSupply();
			await insertSupply();

			const byId = await warehouseModel.getWarehouseById(
				probe.warehouse_id
			);
			expect(Number(byId!.total_shipments)).toBe(2);
			expect(Number(byId!.total_drugs)).toBe(1);
			expect(Number(byId!.total_stock_value)).toBeCloseTo(42.5, 2);
			expect(Number(byId!.total_medical_supply_shipments)).toBe(3);

			const all = await warehouseModel.getAllWarehouses();
			const listed = all.find(
				(r) => r.warehouse_id === probe.warehouse_id
			)!;
			expect(Number(listed.total_stock_value)).toBeCloseTo(42.5, 2);
			expect(Number(listed.total_medical_supply_shipments)).toBe(3);
		});
	});

	describe("getWarehouseById", () => {
		it("should return a warehouse with stats by id", async () => {
			const warehouse = await warehouseModel.getWarehouseById(
				insertedData.warehouses.mainWarehouse.warehouse_id
			);

			expect(warehouse).not.toBeNull();
			expect(warehouse!.name).toBe("Main Warehouse");
			expect(Number(warehouse!.total_shipments)).toBe(1);
			expect(Number(warehouse!.total_medical_supply_shipments)).toBe(1);
		});

		it("should return null for an unknown warehouse", async () => {
			expect(await warehouseModel.getWarehouseById(999999)).toBeNull();
		});
	});

	describe("createWarehouse", () => {
		it("should create and persist a warehouse", async () => {
			const created = await warehouseModel.createWarehouse({
				name: "Probe Warehouse",
				location: "Cellar"
			});

			expect(created.warehouse_id).toBeGreaterThan(0);
			expect(created.name).toBe("Probe Warehouse");

			const persisted = await warehouseModel.getWarehouseById(
				created.warehouse_id
			);
			expect(persisted!.location).toBe("Cellar");
			expect(Number(persisted!.total_shipments)).toBe(0);
		});
	});

	describe("updateWarehouse", () => {
		it("should update name and location", async () => {
			const updated = await warehouseModel.updateWarehouse(
				insertedData.warehouses.mainWarehouse.warehouse_id,
				{ name: "Renamed Warehouse", location: "Floor 9" }
			);

			expect(updated!.name).toBe("Renamed Warehouse");
			expect(updated!.location).toBe("Floor 9");
		});

		it("should return the current warehouse unchanged for an empty update", async () => {
			const warehouseId =
				insertedData.warehouses.mainWarehouse.warehouse_id;
			const result = await warehouseModel.updateWarehouse(warehouseId, {});

			expect(result!.warehouse_id).toBe(warehouseId);
			expect(result!.name).toBe("Main Warehouse");
		});

		it("should return null when updating an unknown warehouse", async () => {
			expect(
				await warehouseModel.updateWarehouse(999999, { name: "x" })
			).toBeNull();
		});
	});

	describe("deleteWarehouse", () => {
		it("should reject deleting a warehouse that contains only medical-supply shipments", async () => {
			const probe = await warehouseModel.createWarehouse({
				name: "Supply Only Warehouse",
				location: "Annex"
			});
			await query(
				`INSERT INTO MedicalSupplyShipment (
					supply_id, warehouse_id, buy_quantity, quantity, buy_price, expiry_date, created_by_user_id
				) VALUES ($1, $2, 4, 4, 1.00, CURRENT_DATE + INTERVAL '1 year', $3)`,
				[
					insertedData.medicalSupplies.disposableSyringe.supply_id,
					probe.warehouse_id,
					insertedData.users.admin.user_id
				]
			);

			await expectAsync(
				warehouseModel.deleteWarehouse(probe.warehouse_id)
			).toBeRejectedWithError(
				"Cannot delete warehouse that contains shipments"
			);

			expect(
				await warehouseModel.getWarehouseById(probe.warehouse_id)
			).not.toBeNull();
		});

		it("should reject deleting a warehouse that contains shipments", async () => {
			await expectAsync(
				warehouseModel.deleteWarehouse(
					insertedData.warehouses.mainWarehouse.warehouse_id
				)
			).toBeRejectedWithError(
				"Cannot delete warehouse that contains shipments"
			);

			const stillThere = await warehouseModel.getWarehouseById(
				insertedData.warehouses.mainWarehouse.warehouse_id
			);
			expect(stillThere).not.toBeNull();
		});

		it("should delete a freshly created warehouse and return true", async () => {
			const created = await warehouseModel.createWarehouse({
				name: "Disposable Warehouse",
				location: "Nowhere"
			});

			expect(await warehouseModel.deleteWarehouse(created.warehouse_id)).toBeTrue();
			expect(
				await warehouseModel.getWarehouseById(created.warehouse_id)
			).toBeNull();
		});

		it("should return false when deleting an unknown warehouse", async () => {
			expect(await warehouseModel.deleteWarehouse(999999)).toBeFalse();
		});
	});

	describe("getWarehouseInventory", () => {
		it("should return in-stock drug shipments ordered by expiry", async () => {
			const main = await warehouseModel.getWarehouseInventory(
				insertedData.warehouses.mainWarehouse.warehouse_id
			);
			expect(main.length).toBe(1);
			expect(main[0].drug_name).toBe("Paracetamol");
			expect(main[0].expiry_status).toBe("ok");

			const emergency = await warehouseModel.getWarehouseInventory(
				insertedData.warehouses.emergencyStorage.warehouse_id
			);
			expect(emergency.length).toBe(2);
			// Paracetamol emergency shipment (expiry +32d) sorts before insulin (+2y).
			expect(emergency[0].drug_name).toBe("Paracetamol");
			expect(emergency[1].drug_name).toBe("Insulin");
			expect(emergency.every((r) => r.expiry_status === "ok")).toBeTrue();
		});

		it("should classify shipments as expired, warning and ok by expiry date", async () => {
			const insertShipment = async (expiryOffsetDays: number) => {
				const { rows } = await query(
					`INSERT INTO DrugShipment (
						drug_id, warehouse_id, buy_quantity, quantity, buy_price, expiry_date, created_by_user_id
					) VALUES ($1, $2, 3, 3, 1.00, CURRENT_DATE + $3::int, $4)
					RETURNING shipment_id`,
					[
						insertedData.drugCards.paracetamol.drug_id,
						insertedData.warehouses.mainWarehouse.warehouse_id,
						expiryOffsetDays,
						insertedData.users.admin.user_id
					]
				);
				return rows[0].shipment_id as number;
			};
			const warningId = await insertShipment(10);
			const expiredId = await insertShipment(-1);

			const inventory = await warehouseModel.getWarehouseInventory(
				insertedData.warehouses.mainWarehouse.warehouse_id
			);
			const byId = new Map(inventory.map((r) => [r.shipment_id, r]));
			// Seeded paracetamolMain shipment expires in ~1 year.
			expect(
				byId.get(
					insertedData.drugShipments.paracetamolMainWarehouse
						.shipment_id
				)!.expiry_status
			).toBe("ok");
			expect(byId.get(warningId)!.expiry_status).toBe("warning");
			expect(byId.get(expiredId)!.expiry_status).toBe("expired");
		});
	});

	describe("getWarehouseShipments", () => {
		it("should return shipments with drug and creator joined", async () => {
			const main = await warehouseModel.getWarehouseShipments(
				insertedData.warehouses.mainWarehouse.warehouse_id
			);
			expect(main.length).toBe(1);
			expect(main[0].drug_name).toBe("Paracetamol");
			expect(main[0].created_by_username).toBe("admin");

			const emergency = await warehouseModel.getWarehouseShipments(
				insertedData.warehouses.emergencyStorage.warehouse_id
			);
			expect(emergency.length).toBe(2);
			expect(
				emergency.every((r) => r.created_by_username === "admin")
			).toBeTrue();
		});
	});
});
