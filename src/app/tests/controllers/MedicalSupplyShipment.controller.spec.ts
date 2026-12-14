import type { Request, Response } from "express";
import { MedicalSupplyShipmentController } from "../../controllers/MedicalSupplyShipment.controller.js";
import MedicalSupplyShipmentModel from "../../models/MedicalSupplyShipment.model.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";

interface MockResponse {
	status: jasmine.Spy;
	json: jasmine.Spy;
	send: jasmine.Spy;
}

function makeResponse(): MockResponse {
	const json = jasmine.createSpy("json");
	const send = jasmine.createSpy("send");
	const status = jasmine
		.createSpy("status")
		.and.callFake(() => ({ json, send }));
	return { status, json, send };
}

function asResponse(response: MockResponse): Response {
	return response as unknown as Response;
}

function makeRequest(args: {
	params?: Record<string, string>;
	body?: Record<string, unknown>;
	user?: { userId: number } | undefined;
}): Request {
	return {
		params: args.params ?? {},
		body: args.body ?? {},
		user: "user" in args ? args.user : { userId: 1 }
	} as unknown as Request;
}

function lastPayload(res: MockResponse): Record<string, unknown> {
	return res.json.calls.mostRecent().args[0] as Record<string, unknown>;
}

(process.env.NODE_ENV === "test" ? describe : xdescribe)(
	"MedicalSupplyShipmentController",
	() => {
		const controller = new MedicalSupplyShipmentController();
		let insertedData: TestData;
		let adminUser: { userId: number };

		beforeEach(async () => {
			await dbHelper.clearDatabase();
			insertedData = await dbHelper.seedDatabase();
			adminUser = { userId: insertedData.users.admin.user_id };
		});

		const validBody = () => ({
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
		});

		describe("getAllShipments", () => {
			it("returns seeded shipments via res.json with names and prices", async () => {
				const res = makeResponse();
				await controller.getAllShipments(makeRequest({}), asResponse(res));

				const payload = lastPayload(res) as unknown as Array<
					Record<string, unknown>
				>;
				expect(payload.length).toBe(2);
				expect(
					payload.some((r) => r.supply_name === "Disposable Syringe 5ml")
				).toBeTrue();
				expect(payload.every((r) => Array.isArray(r.prices))).toBeTrue();
			});
		});

		describe("getShipmentById", () => {
			it("returns a shipment by id and 404s unknown ids", async () => {
				const found = makeResponse();
				await controller.getShipmentById(
					makeRequest({
						params: {
							id: String(
								insertedData.medicalSupplyShipments.syringeMainWarehouse
									.shipment_id
							)
						}
					}),
					asResponse(found)
				);
				expect(lastPayload(found).supply_name).toBe(
					"Disposable Syringe 5ml"
				);

				const unknown = makeResponse();
				await controller.getShipmentById(
					makeRequest({ params: { id: "999999" } }),
					asResponse(unknown)
				);
				expect(unknown.status).toHaveBeenCalledWith(404);
			});
		});

		describe("createShipment", () => {
			it("creates a shipment (201) from the request body", async () => {
				const res = makeResponse();
				await controller.createShipment(
					makeRequest({ body: validBody(), user: adminUser }),
					asResponse(res)
				);

				expect(res.status).toHaveBeenCalledWith(201);
				const payload = lastPayload(res);
				expect(payload.shipment_id).toBeGreaterThan(0);
				const stored = await MedicalSupplyShipmentModel.getShipmentById(
					payload.shipment_id as number
				);
				expect(stored.prices.length).toBe(1);
			});

			it("rejects missing required fields with 400", async () => {
				const res = makeResponse();
				await controller.createShipment(
					makeRequest({
						body: { supply_id: 1 },
						user: adminUser
					}),
					asResponse(res)
				);
				expect(res.status).toHaveBeenCalledWith(400);
				expect(lastPayload(res)).toEqual({
					error: "Missing required fields"
				});
			});
		});

		describe("updateShipment", () => {
			it("updates quantity via res.json and 404s unknown shipments", async () => {
				const shipmentId =
					insertedData.medicalSupplyShipments.syringeMainWarehouse
						.shipment_id;
				const res = makeResponse();
				await controller.updateShipment(
					makeRequest({
						params: { id: String(shipmentId) },
						body: { quantity: 150 }
					}),
					asResponse(res)
				);
				expect(Number(lastPayload(res).quantity)).toBe(150);

				const unknown = makeResponse();
				await controller.updateShipment(
					makeRequest({
						params: { id: "999999" },
						body: { quantity: 1 }
					}),
					asResponse(unknown)
				);
				expect(unknown.status).toHaveBeenCalledWith(404);
			});
		});

		describe("deleteShipment", () => {
			it("deletes a fresh shipment (204), 400s used ones and 404s unknown", async () => {
				const created = await MedicalSupplyShipmentModel.createShipment(
					validBody(),
					adminUser.userId
				);
				const res = makeResponse();
				await controller.deleteShipment(
					makeRequest({ params: { id: String(created.shipment_id) } }),
					asResponse(res)
				);
				expect(res.status).toHaveBeenCalledWith(204);
				expect(res.send).toHaveBeenCalled();

				const used = makeResponse();
				await controller.deleteShipment(
					makeRequest({
						params: {
							id: String(
								insertedData.medicalSupplyShipments.syringeMainWarehouse
									.shipment_id
							)
						}
					}),
					asResponse(used)
				);
				expect(used.status).toHaveBeenCalledWith(400);

				const unknown = makeResponse();
				await controller.deleteShipment(
					makeRequest({ params: { id: "999999" } }),
					asResponse(unknown)
				);
				expect(unknown.status).toHaveBeenCalledWith(404);
			});
		});

		describe("getShipmentsBySupply / getShipmentsByWarehouse", () => {
			it("returns shipments by supply via res.json", async () => {
				const res = makeResponse();
				await controller.getShipmentsBySupply(
					makeRequest({
						params: {
							id: String(insertedData.medicalSupplies.eyeDrops.supply_id)
						}
					}),
					asResponse(res)
				);

				const payload = lastPayload(res) as unknown as Array<
					Record<string, unknown>
				>;
				expect(payload.length).toBe(1);
				expect(payload[0].warehouse_name).toBe("Emergency Storage");
			});

			it("returns shipments by warehouse via res.json", async () => {
				const res = makeResponse();
				await controller.getShipmentsByWarehouse(
					makeRequest({
						params: {
							id: String(insertedData.warehouses.mainWarehouse.warehouse_id)
						}
					}),
					asResponse(res)
				);

				const payload = lastPayload(res) as unknown as Array<
					Record<string, unknown>
				>;
				expect(payload.length).toBe(1);
				expect(payload[0].supply_name).toBe("Disposable Syringe 5ml");
			});
		});
	}
);
