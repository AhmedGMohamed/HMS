import { PriceListModel } from "../../models/PriceList.model.js";
import { query } from "../../models/database/connection.js";
import { TestData, dbHelper } from "../helpers/db.helper.js";

async function idleInTransactionCount(): Promise<number> {
	const result = await query(
		"SELECT COUNT(*)::int AS count FROM pg_stat_activity WHERE usename = current_user AND state = 'idle in transaction'"
	);
	return result.rows[0].count;
}

describe("PriceListModel", () => {
	let priceListModel: PriceListModel;
	let insertedData: TestData;

	beforeAll(() => {
		expect(process.env.NODE_ENV).toBe("test");
	});

	beforeEach(async () => {
		priceListModel = new PriceListModel();
		await dbHelper.clearDatabase();
		insertedData = await dbHelper.seedDatabase();
	});

	describe("getAllPriceLists", () => {
		it("should return all price lists", async () => {
			const { rows: result } = await priceListModel.getAllPriceLists();
			const defaultList = result.find(
				p => p.is_default === true
			)

			expect(result.length).toBe(3);
			expect(result.some(p => p.name === "Standard")).toBeTrue();
			expect(defaultList).toBeDefined();
			expect(result[2].name).toBeTruthy();
		});

		it("should return empty array when no price lists exist", async () => {
			await dbHelper.clearDatabase();

			const { rows: result } = await priceListModel.getAllPriceLists();
			expect(result.length).toBe(0);
		});

		it("should paginate with a stable total", async () => {
			const first = await priceListModel.getAllPriceLists({
				offset: 0,
				limit: 2
			});
			expect(first.total).toBe(3);
			expect(first.rows.length).toBe(2);

			const second = await priceListModel.getAllPriceLists({
				offset: 2,
				limit: 2
			});
			expect(second.total).toBe(3);
			expect(second.rows.length).toBe(1);
		});

		it("should filter by name", async () => {
			const { rows, total } = await priceListModel.getAllPriceLists({
				search: "Stan"
			});
			expect(total).toBe(1);
			expect(rows[0].name).toBe("Standard");
		});
	});

	describe("getPriceListById", () => {
		it("should return price list by id", async () => {
			const seededList = insertedData.priceLists.standard;

			const result = await priceListModel.getPriceListById(
				seededList.pricelist_id
			);

			expect(result).not.toBeNull();
			expect(result.name).toBe(seededList.name);
		});

		it("should throw error for non-existent price list", async () => {
			await expectAsync(
				priceListModel.getPriceListById(99999)
			).toBeRejectedWithError("Price list not found");
		});
	});

	describe("createPriceList", () => {
		it("should create a new price list", async () => {
			const result = await priceListModel.createPriceList({
				name: "New Price List",
				is_default: false
			});

			expect(result.name).toBe("New Price List");
			expect(result.is_default).toBeFalse();
		});

		it("should handle default price list creation", async () => {
			// Create another default price list
			await priceListModel.createPriceList({
				name: "New Default List",
				is_default: true
			});

			// Verify only the new one is default
			const { rows: allLists } = await priceListModel.getAllPriceLists();
			const defaultLists = allLists.filter((list) => list.is_default);

			expect(defaultLists.length).toBe(1);
			expect(defaultLists[0].name).toBe("New Default List");
		});

		it("should roll back the unset-default update when the insert fails", async () => {
			await expectAsync(
				priceListModel.createPriceList({
					name: "Rollback List",
					is_default: "not-a-boolean" as unknown as boolean
				})
			).toBeRejectedWithError(/invalid input syntax for type boolean/);

			const defaultList = await priceListModel.getDefaultPriceList();
			expect(defaultList.pricelist_id).toBe(
				insertedData.priceLists.standard.pricelist_id
			);
			expect(await idleInTransactionCount()).toBe(0);
		});
	});

	describe("updatePriceList", () => {
		it("should update price list name", async () => {
			const seededList = insertedData.priceLists.standard;
			const result = await priceListModel.updatePriceList(
				seededList.pricelist_id,
				{ name: "Updated Name" }
			);

			expect(result.name).toBe("Updated Name");
		});

		it("should handle default status update", async () => {
			const list1 = insertedData.priceLists.standard;
			const list2 = insertedData.priceLists.vip;

			await priceListModel.updatePriceList(list2.pricelist_id, {
				is_default: true
			});

			const { rows: updatedLists } = await priceListModel.getAllPriceLists();
			expect(
				updatedLists.find((l) => l.pricelist_id === list1.pricelist_id)!
					.is_default
			).toBeFalse();
			expect(
				updatedLists.find((l) => l.pricelist_id === list2.pricelist_id)!
					.is_default
			).toBeTrue();
		});

		it("should reject unsetting the default and leave it unchanged", async () => {
			const seededList = insertedData.priceLists.standard;

			await expectAsync(
				priceListModel.updatePriceList(seededList.pricelist_id, {
					is_default: false
				})
			).toBeRejectedWithError(
				"Cannot unset the default price list. Set another list as default first."
			);

			const unchanged = await priceListModel.getPriceListById(
				seededList.pricelist_id
			);
			expect(unchanged.is_default).toBeTrue();
			expect(await idleInTransactionCount()).toBe(0);
		});
	});

	describe("deletePriceList", () => {
		it("should delete non-default price list", async () => {
			const seededList = insertedData.priceLists.vip;

			await priceListModel.deletePriceList(seededList.pricelist_id);

			const { rows: lists } = await priceListModel.getAllPriceLists();
			expect(lists.length).toBe(2);
		});

		it("should not allow deletion of default price list", async () => {
			const seededList = insertedData.priceLists.standard;

			await expectAsync(
				priceListModel.deletePriceList(seededList.pricelist_id)
			).toBeRejectedWithError("Cannot delete the default price list");
		});

		it("should delete a freshly created unreferenced price list", async () => {
			const created = await priceListModel.createPriceList({
				name: "Disposable List",
				is_default: false
			});

			await priceListModel.deletePriceList(created.pricelist_id);

			await expectAsync(
				priceListModel.getPriceListById(created.pricelist_id)
			).toBeRejectedWithError("Price list not found");
		});

		it("should delete a price list referenced by service prices, cascading its ServicePrice rows", async () => {
			const created = await priceListModel.createPriceList({
				name: "Referenced List",
				is_default: false
			});
			await priceListModel.setPricesForList(created.pricelist_id, {
				services: [{ service_id: insertedData.services.roomService.service_id, price: 123 }]
			});
			const before = await query(
				"SELECT COUNT(*)::int AS count FROM ServicePrice WHERE pricelist_id = $1",
				[created.pricelist_id]
			);
			expect(before.rows[0].count).toBe(1);

			// ServicePrice.pricelist_id is ON DELETE CASCADE (by design):
			// deleting the list resolves and its price rows are gone.
			await priceListModel.deletePriceList(created.pricelist_id);

			await expectAsync(
				priceListModel.getPriceListById(created.pricelist_id)
			).toBeRejectedWithError("Price list not found");
			const after = await query(
				"SELECT COUNT(*)::int AS count FROM ServicePrice WHERE pricelist_id = $1",
				[created.pricelist_id]
			);
			expect(after.rows[0].count).toBe(0);
			expect(await idleInTransactionCount()).toBe(0);
		});
	});

	describe("setPricesForList", () => {
		const servicePrice = async (pricelistId: number, serviceId: number) => {
			const result = await query(
				"SELECT price FROM ServicePrice WHERE pricelist_id = $1 AND service_id = $2",
				[pricelistId, serviceId]
			);
			return result.rows[0]?.price ?? null;
		};

		it("should upsert and remove service prices", async () => {
			const created = await priceListModel.createPriceList({
				name: "Bulk List",
				is_default: false
			});
			const serviceId = insertedData.services.medicalCheck.service_id;

			const upserted = await priceListModel.setPricesForList(
				created.pricelist_id,
				{ services: [{ service_id: serviceId, price: 555 }] }
			);
			expect(upserted.removed_prices).toBe(0);
			// DECIMAL prices come back from pg as numeric strings.
			expect(await servicePrice(created.pricelist_id, serviceId)).toBe("555.00");

			const removed = await priceListModel.setPricesForList(
				created.pricelist_id,
				{ services: [{ service_id: serviceId, price: null }] }
			);
			expect(removed.removed_prices).toBe(1);
			expect(await servicePrice(created.pricelist_id, serviceId)).toBeNull();
		});

		it("should roll back earlier entries when a later entry fails", async () => {
			const created = await priceListModel.createPriceList({
				name: "Atomic Bulk List",
				is_default: false
			});
			const serviceId = insertedData.services.medicalCheck.service_id;

			await expectAsync(
				priceListModel.setPricesForList(created.pricelist_id, {
					services: [{ service_id: serviceId, price: 777 }],
					drug_shipments: [
						{ shipment_id: "bad" as unknown as number, price: 10 }
					]
				})
			).toBeRejectedWithError(
				/Invalid price data: shipment_id is required for each ShipmentPrice entry/
			);

			expect(await servicePrice(created.pricelist_id, serviceId)).toBeNull();
			expect(await idleInTransactionCount()).toBe(0);
		});

		it("should reject an unknown price list", async () => {
			await expectAsync(
				priceListModel.setPricesForList(999999, { services: [] })
			).toBeRejectedWithError("Price list not found");
			expect(await idleInTransactionCount()).toBe(0);
		});
	});

	afterAll(async () => {
		await dbHelper.clearDatabase();
	});
});
