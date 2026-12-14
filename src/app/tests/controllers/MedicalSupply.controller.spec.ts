import type { Request, Response } from "express";
import { MedicalSupplyController } from "../../controllers/MedicalSupply.controller.js";
import MedicalSupplyModel from "../../models/MedicalSupply.model.js";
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
	query?: Record<string, unknown>;
	body?: Record<string, unknown>;
	user?: { userId: number } | undefined;
}): Request {
	return {
		params: args.params ?? {},
		query: args.query ?? {},
		body: args.body ?? {},
		user: "user" in args ? args.user : { userId: 1 }
	} as unknown as Request;
}

function lastPayload(res: MockResponse): Record<string, unknown> {
	return res.json.calls.mostRecent().args[0] as Record<string, unknown>;
}

(process.env.NODE_ENV === "test" ? describe : xdescribe)(
	"MedicalSupplyController",
	() => {
		const controller = new MedicalSupplyController();
		let insertedData: TestData;
		let adminUser: { userId: number };

		beforeEach(async () => {
			await dbHelper.clearDatabase();
			insertedData = await dbHelper.seedDatabase();
			adminUser = { userId: insertedData.users.admin.user_id };
		});

		describe("getAllMedicalSupplies", () => {
			it("returns the paginated envelope over seeded supplies", async () => {
				const res = makeResponse();
				await controller.getAllMedicalSupplies(
					makeRequest({ query: {} }),
					asResponse(res)
				);

				expect(res.status).toHaveBeenCalledWith(200);
				const payload = lastPayload(res) as {
					data: unknown[];
					total: number;
				};
				expect(payload.total).toBe(2);
				expect(payload.data.length).toBe(2);
			});
		});

		describe("getMedicalSupplyById", () => {
			it("returns a supply via res.json and 404s unknown ids", async () => {
				const found = makeResponse();
				await controller.getMedicalSupplyById(
					makeRequest({
						params: {
							id: String(insertedData.medicalSupplies.eyeDrops.supply_id)
						}
					}),
					asResponse(found)
				);
				expect(lastPayload(found).name).toBe("Eye Drops 10ml");

				const unknown = makeResponse();
				await controller.getMedicalSupplyById(
					makeRequest({ params: { id: "999999" } }),
					asResponse(unknown)
				);
				expect(unknown.status).toHaveBeenCalledWith(404);
				expect(lastPayload(unknown)).toEqual({
					error: "Medical supply not found"
				});
			});
		});

		describe("createMedicalSupply", () => {
			it("creates a supply (201) stamped with the caller", async () => {
				const res = makeResponse();
				await controller.createMedicalSupply(
					makeRequest({
						body: {
							name: "Controller Gauze",
							manufacturer: "ProbeCo",
							is_obligatory_continuous: true,
							sale_quantity: 10,
							min_stock_alert: 15
						},
						user: adminUser
					}),
					asResponse(res)
				);

				expect(res.status).toHaveBeenCalledWith(201);
				const payload = lastPayload(res);
				expect(payload.name).toBe("Controller Gauze");
				expect(payload.created_by_user_id).toBe(adminUser.userId);
			});

			it("rejects missing fields and non-positive sale quantities with 400", async () => {
				const missing = makeResponse();
				await controller.createMedicalSupply(
					makeRequest({ body: { name: "No Qty" }, user: adminUser }),
					asResponse(missing)
				);
				expect(missing.status).toHaveBeenCalledWith(400);

				const zeroQty = makeResponse();
				await controller.createMedicalSupply(
					makeRequest({
						body: { name: "Zero Qty", sale_quantity: 0 },
						user: adminUser
					}),
					asResponse(zeroQty)
				);
				expect(zeroQty.status).toHaveBeenCalledWith(400);
			});

			it("returns 409 for a duplicate name", async () => {
				const res = makeResponse();
				await controller.createMedicalSupply(
					makeRequest({
						body: {
							name: "Disposable Syringe 5ml",
							sale_quantity: 5,
							is_obligatory_continuous: true
						},
						user: adminUser
					}),
					asResponse(res)
				);
				expect(res.status).toHaveBeenCalledWith(409);
			});
		});

		describe("updateMedicalSupply", () => {
			it("updates fields via res.json", async () => {
				const res = makeResponse();
				await controller.updateMedicalSupply(
					makeRequest({
						params: {
							id: String(insertedData.medicalSupplies.eyeDrops.supply_id)
						},
						body: { sale_quantity: 42 }
					}),
					asResponse(res)
				);

				expect(lastPayload(res).sale_quantity).toBe(42);
			});

			it("returns 404 for unknown supplies and 400 for invalid quantities", async () => {
				const unknown = makeResponse();
				await controller.updateMedicalSupply(
					makeRequest({
						params: { id: "999999" },
						body: { sale_quantity: 1 }
					}),
					asResponse(unknown)
				);
				expect(unknown.status).toHaveBeenCalledWith(404);

				const badQty = makeResponse();
				await controller.updateMedicalSupply(
					makeRequest({
						params: {
							id: String(insertedData.medicalSupplies.eyeDrops.supply_id)
						},
						body: { sale_quantity: 0 }
					}),
					asResponse(badQty)
				);
				expect(badQty.status).toHaveBeenCalledWith(400);
			});
		});

		describe("deleteMedicalSupply", () => {
			it("deletes a fresh supply (204) and 400s seeded ones with shipments", async () => {
				const created = await MedicalSupplyModel.createMedicalSupply(
					{
						name: "Disposable Supply",
						is_obligatory_continuous: false,
						sale_quantity: 1
					},
					adminUser.userId
				);
				const res = makeResponse();
				await controller.deleteMedicalSupply(
					makeRequest({ params: { id: String(created.supply_id) } }),
					asResponse(res)
				);
				expect(res.status).toHaveBeenCalledWith(204);
				expect(res.send).toHaveBeenCalled();

				const seeded = makeResponse();
				await controller.deleteMedicalSupply(
					makeRequest({
						params: {
							id: String(
								insertedData.medicalSupplies.disposableSyringe.supply_id
							)
						}
					}),
					asResponse(seeded)
				);
				expect(seeded.status).toHaveBeenCalledWith(400);
				expect(lastPayload(seeded).error).toContain("Cannot delete");
			});
		});

		describe("searchMedicalSupplies / suggestions / low stock", () => {
			it("searches by term via res.json and 400s blank terms", async () => {
				const res = makeResponse();
				await controller.searchMedicalSupplies(
					makeRequest({ query: { q: "Eye" } }),
					asResponse(res)
				);
				const payload = lastPayload(res) as unknown as Array<
					Record<string, unknown>
				>;
				expect(payload.map((r) => r.name)).toEqual(["Eye Drops 10ml"]);

				const blank = makeResponse();
				await controller.searchMedicalSupplies(
					makeRequest({ query: {} }),
					asResponse(blank)
				);
				expect(blank.status).toHaveBeenCalledWith(400);
			});

			it("suggests by prefix via res.json and 400s blank prefixes", async () => {
				const res = makeResponse();
				await controller.getMedicalSupplySuggestions(
					makeRequest({ query: { prefix: "Di" } }),
					asResponse(res)
				);
				const payload = lastPayload(res) as unknown as Array<
					Record<string, unknown>
				>;
				expect(payload.map((r) => r.name)).toEqual([
					"Disposable Syringe 5ml"
				]);

				const blank = makeResponse();
				await controller.getMedicalSupplySuggestions(
					makeRequest({ query: {} }),
					asResponse(blank)
				);
				expect(blank.status).toHaveBeenCalledWith(400);
			});

			it("returns low-stock supplies via res.json (empty when seeded)", async () => {
				const res = makeResponse();
				await controller.getLowStockSupplies(
					makeRequest({}),
					asResponse(res)
				);
				expect(lastPayload(res) as unknown).toEqual([]);
			});
		});
	}
);
