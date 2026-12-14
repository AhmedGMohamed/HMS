import type { Request, Response } from "express";
import { WarehouseController } from "../../controllers/Warehouse.controller.js";
import WarehouseModel from "../../models/Warehouse.model.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";

interface MockResponse {
	status: jasmine.Spy;
	json: jasmine.Spy;
}

function makeResponse(): MockResponse {
	const json = jasmine.createSpy("json");
	const status = jasmine.createSpy("status").and.callFake(() => ({ json }));
	return { status, json };
}

function asResponse(response: MockResponse): Response {
	return response as unknown as Response;
}

function makeRequest(args: {
	params?: Record<string, string>;
	body?: Record<string, unknown>;
}): Request {
	return {
		params: args.params ?? {},
		body: args.body ?? {}
	} as unknown as Request;
}

function lastPayload(res: MockResponse) {
	return res.json.calls.mostRecent().args[0];
}

(process.env.NODE_ENV === "test" ? describe : xdescribe)(
	"WarehouseController",
	() => {
		const controller = new WarehouseController();
		let insertedData: TestData;

		beforeEach(async () => {
			await dbHelper.clearDatabase();
			insertedData = await dbHelper.seedDatabase();
		});

		describe("getAllWarehouses", () => {
			it("returns seeded warehouses with drug and medical-supply stats", async () => {
				const res = makeResponse();
				await controller.getAllWarehouses(makeRequest({}), asResponse(res));

				expect(res.status).toHaveBeenCalledWith(200);
				const payload = lastPayload(res);
				expect(payload.length).toBe(2);
				const main = payload.find(
					(w: { name: string }) => w.name === "Main Warehouse"
				);
				expect(Number(main.total_shipments)).toBe(1);
				expect(Number(main.total_medical_supply_shipments)).toBe(1);
			});
		});

		describe("getWarehouseById", () => {
			it("returns a warehouse by id (200)", async () => {
				const res = makeResponse();
				await controller.getWarehouseById(
					makeRequest({
						params: {
							id: String(insertedData.warehouses.mainWarehouse.warehouse_id)
						}
					}),
					asResponse(res)
				);

				expect(res.status).toHaveBeenCalledWith(200);
				expect(lastPayload(res).name).toBe("Main Warehouse");
			});

			it("returns 400 for a non-numeric id and 404 for an unknown id", async () => {
				const bad = makeResponse();
				await controller.getWarehouseById(
					makeRequest({ params: { id: "abc" } }),
					asResponse(bad)
				);
				expect(bad.status).toHaveBeenCalledWith(400);

				const unknown = makeResponse();
				await controller.getWarehouseById(
					makeRequest({ params: { id: "999999" } }),
					asResponse(unknown)
				);
				expect(unknown.status).toHaveBeenCalledWith(404);
				expect(lastPayload(unknown)).toEqual({
					error: "Warehouse not found"
				});
			});
		});

		describe("createWarehouse", () => {
			it("creates a warehouse (201) with the success message envelope", async () => {
				const res = makeResponse();
				await controller.createWarehouse(
					makeRequest({
						body: { name: "  New Warehouse  ", location: "  Building C  " }
					}),
					asResponse(res)
				);

				expect(res.status).toHaveBeenCalledWith(201);
				const payload = lastPayload(res);
				expect(payload.message).toBe("Warehouse created successfully");
				expect(payload.warehouse.name).toBe("New Warehouse");
				expect(payload.warehouse.location).toBe("Building C");
			});

			it("rejects missing fields and too-short name/location with 400", async () => {
				const missing = makeResponse();
				await controller.createWarehouse(
					makeRequest({ body: { name: "Only Name" } }),
					asResponse(missing)
				);
				expect(missing.status).toHaveBeenCalledWith(400);

				const shortName = makeResponse();
				await controller.createWarehouse(
					makeRequest({
						body: { name: "Ab", location: "Long Enough" }
					}),
					asResponse(shortName)
				);
				expect(shortName.status).toHaveBeenCalledWith(400);

				const shortLocation = makeResponse();
				await controller.createWarehouse(
					makeRequest({
						body: { name: "Valid Name", location: "Ab" }
					}),
					asResponse(shortLocation)
				);
				expect(shortLocation.status).toHaveBeenCalledWith(400);
			});
		});

		describe("updateWarehouse", () => {
			it("updates fields (200) with the success message envelope", async () => {
				const res = makeResponse();
				await controller.updateWarehouse(
					makeRequest({
						params: {
							id: String(insertedData.warehouses.mainWarehouse.warehouse_id)
						},
						body: { name: "Renamed Warehouse" }
					}),
					asResponse(res)
				);

				expect(res.status).toHaveBeenCalledWith(200);
				const payload = lastPayload(res);
				expect(payload.message).toBe("Warehouse updated successfully");
				expect(payload.warehouse.name).toBe("Renamed Warehouse");
			});

			it("rejects empty bodies, short values and bad ids", async () => {
				const id = String(
					insertedData.warehouses.mainWarehouse.warehouse_id
				);
				const empty = makeResponse();
				await controller.updateWarehouse(
					makeRequest({ params: { id }, body: {} }),
					asResponse(empty)
				);
				expect(empty.status).toHaveBeenCalledWith(400);

				const short = makeResponse();
				await controller.updateWarehouse(
					makeRequest({ params: { id }, body: { name: "Ab" } }),
					asResponse(short)
				);
				expect(short.status).toHaveBeenCalledWith(400);

				const badId = makeResponse();
				await controller.updateWarehouse(
					makeRequest({ params: { id: "abc" }, body: { name: "Valid" } }),
					asResponse(badId)
				);
				expect(badId.status).toHaveBeenCalledWith(400);
			});

			it("returns 404 for an unknown warehouse", async () => {
				const res = makeResponse();
				await controller.updateWarehouse(
					makeRequest({
						params: { id: "999999" },
						body: { name: "Ghost Warehouse" }
					}),
					asResponse(res)
				);
				expect(res.status).toHaveBeenCalledWith(404);
			});
		});

		describe("deleteWarehouse", () => {
			it("deletes a fresh warehouse (200)", async () => {
				const created = await WarehouseModel.createWarehouse({
					name: "Disposable Warehouse",
					location: "Nowhere"
				});
				const res = makeResponse();
				await controller.deleteWarehouse(
					makeRequest({ params: { id: String(created.warehouse_id) } }),
					asResponse(res)
				);

				expect(res.status).toHaveBeenCalledWith(200);
				expect(lastPayload(res)).toEqual({
					message: "Warehouse deleted successfully"
				});
				expect(
					await WarehouseModel.getWarehouseById(created.warehouse_id)
				).toBeNull();
			});

			it("rejects deleting a warehouse with shipments (400) and unknown ids (404)", async () => {
				const seeded = makeResponse();
				await controller.deleteWarehouse(
					makeRequest({
						params: {
							id: String(insertedData.warehouses.mainWarehouse.warehouse_id)
						}
					}),
					asResponse(seeded)
				);
				expect(seeded.status).toHaveBeenCalledWith(400);
				expect(lastPayload(seeded).error).toContain("Cannot delete");

				const unknown = makeResponse();
				await controller.deleteWarehouse(
					makeRequest({ params: { id: "999999" } }),
					asResponse(unknown)
				);
				expect(unknown.status).toHaveBeenCalledWith(404);
			});
		});

		describe("getWarehouseInventory / getWarehouseShipments", () => {
			it("returns inventory rows for a warehouse and 400s bad ids", async () => {
				const res = makeResponse();
				await controller.getWarehouseInventory(
					makeRequest({
						params: {
							id: String(insertedData.warehouses.mainWarehouse.warehouse_id)
						}
					}),
					asResponse(res)
				);
				expect(res.status).toHaveBeenCalledWith(200);
				const payload = lastPayload(res);
				expect(payload.length).toBe(1);
				expect(payload[0].drug_name).toBe("Paracetamol");
				expect(payload[0].expiry_status).toBe("ok");

				const bad = makeResponse();
				await controller.getWarehouseInventory(
					makeRequest({ params: { id: "abc" } }),
					asResponse(bad)
				);
				expect(bad.status).toHaveBeenCalledWith(400);
			});

			it("returns shipments with creator joined and 400s bad ids", async () => {
				const res = makeResponse();
				await controller.getWarehouseShipments(
					makeRequest({
						params: {
							id: String(insertedData.warehouses.mainWarehouse.warehouse_id)
						}
					}),
					asResponse(res)
				);
				expect(res.status).toHaveBeenCalledWith(200);
				const payload = lastPayload(res);
				expect(payload.length).toBe(1);
				expect(payload[0].created_by_username).toBe("admin");

				const bad = makeResponse();
				await controller.getWarehouseShipments(
					makeRequest({ params: { id: "abc" } }),
					asResponse(bad)
				);
				expect(bad.status).toHaveBeenCalledWith(400);
			});
		});
	}
);
