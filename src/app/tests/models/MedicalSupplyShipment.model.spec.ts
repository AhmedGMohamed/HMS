import { MedicalSupplyShipmentModel } from "../../models/MedicalSupplyShipment.model.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";
import { query } from "../../models/database/connection.js";

async function idleInTransactionCount(): Promise<number> {
	const result = await query(
		`SELECT COUNT(*)::int AS count FROM pg_stat_activity WHERE usename = current_user AND state = 'idle in transaction'`
	);
	return result.rows[0].count;
}

describe("MedicalSupplyShipmentModel", () => {
	let insertedData: TestData;
	const shipmentModel = new MedicalSupplyShipmentModel();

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

	describe("createShipment", () => {
		it("should create a shipment with prices inside the transaction", async () => {
			const result = await shipmentModel.createShipment(
				{
					supply_id: insertedData.medicalSupplies.eyeDrops.supply_id,
					warehouse_id: insertedData.warehouses.mainWarehouse.warehouse_id,
					quantity: 50,
					buy_price: 2,
					expiry_date: "2027-01-01",
					prices: [
						{
							pricelist_id: insertedData.priceLists.standard.pricelist_id,
							price: 3
						}
					]
				},
				insertedData.users.admin.user_id
			);

			expect(result.shipment_id).toBeGreaterThan(0);
			expect(Number(result.quantity)).toBe(50);

			const fetched = await shipmentModel.getShipmentById(result.shipment_id);
			expect(fetched.prices).toHaveSize(1);
		});

		it("should roll back the shipment insert when a pricelist is invalid", async () => {
			const supplyId = insertedData.medicalSupplies.eyeDrops.supply_id;
			const countShipments = async (): Promise<number> => {
				const result = await query(
					`SELECT COUNT(*)::int AS count FROM MedicalSupplyShipment WHERE supply_id = $1`,
					[supplyId]
				);
				return result.rows[0].count;
			};
			const before = await countShipments();

			await expectAsync(
				shipmentModel.createShipment(
					{
						supply_id: supplyId,
						warehouse_id: insertedData.warehouses.mainWarehouse.warehouse_id,
						quantity: 50,
						buy_price: 2,
						expiry_date: "2027-01-01",
						prices: [{ pricelist_id: 999999, price: 3 }]
					},
					insertedData.users.admin.user_id
				)
			).toBeRejectedWithError(/foreign key/);

			expect(await countShipments()).toBe(before);
			expect(await idleInTransactionCount()).toBe(0);
		});
	});

	describe("updateShipment", () => {
		it("should update quantity and upsert prices", async () => {
			const shipmentId = insertedData.medicalSupplyShipments.syringeMainWarehouse.shipment_id;
			const result = await shipmentModel.updateShipment(shipmentId, {
				quantity: 150,
				prices: [
					{
						pricelist_id: insertedData.priceLists.standard.pricelist_id,
						price: 9
					}
				]
			});

			expect(Number(result.quantity)).toBe(150);
		});

		it("should roll back the field update when a pricelist is invalid", async () => {
			const shipmentId = insertedData.medicalSupplyShipments.syringeMainWarehouse.shipment_id;
			const before = await shipmentModel.getShipmentById(shipmentId);

			await expectAsync(
				shipmentModel.updateShipment(shipmentId, {
					quantity: 10,
					prices: [{ pricelist_id: 999999, price: 9 }]
				})
			).toBeRejectedWithError(/foreign key/);

			const after = await shipmentModel.getShipmentById(shipmentId);
			expect(Number(after.quantity)).toBe(Number(before.quantity));
			expect(await idleInTransactionCount()).toBe(0);
		});
	});

	describe("deleteShipment", () => {
		it("should delete a fresh shipment", async () => {
			const created = await shipmentModel.createShipment(
				{
					supply_id: insertedData.medicalSupplies.eyeDrops.supply_id,
					warehouse_id: insertedData.warehouses.mainWarehouse.warehouse_id,
					quantity: 10,
					buy_price: 2,
					expiry_date: "2027-01-01",
					prices: []
				},
				insertedData.users.admin.user_id
			);

			await shipmentModel.deleteShipment(created.shipment_id);

			await expectAsync(
				shipmentModel.getShipmentById(created.shipment_id)
			).toBeRejectedWithError("Shipment not found");
		});

		it("should reject deleting a shipment used in transactions without leaking", async () => {
			const shipmentId = insertedData.medicalSupplyShipments.syringeMainWarehouse.shipment_id;

			await expectAsync(
				shipmentModel.deleteShipment(shipmentId)
			).toBeRejectedWithError(
				"Cannot delete shipment that has been used in transactions"
			);

			expect(await idleInTransactionCount()).toBe(0);
			const stillThere = await shipmentModel.getShipmentById(shipmentId);
			expect(stillThere.shipment_id).toBe(shipmentId);
		});
	});
});
