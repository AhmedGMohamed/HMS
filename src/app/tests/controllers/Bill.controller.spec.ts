import type { Request, Response } from "express";
import BillController from "../../controllers/Bill.controller.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";

interface MockResponse {
	status: jasmine.Spy;
	json: jasmine.Spy;
}

function makeResponse(): MockResponse {
	const json = jasmine.createSpy("json");
	const status = jasmine
		.createSpy("status")
		.and.callFake(() => ({ json }));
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
	return res.json.calls.mostRecent().args[0] as Record<string, unknown>;
}

(process.env.NODE_ENV === "test" ? describe : xdescribe)("BillController", () => {
	let insertedData: TestData;

	beforeEach(async () => {
		await dbHelper.clearDatabase();
		insertedData = await dbHelper.seedDatabase();
	});

	describe("getBillById", () => {
		it("returns the seeded bill with joined details via res.json", async () => {
			const res = makeResponse();
			await BillController.getBillById(
				makeRequest({
					params: { id: String(insertedData.bills.johnsBill.bill_id) }
				}),
				asResponse(res)
			);

			const payload = lastPayload(res);
			expect(payload.bill_id).toBe(insertedData.bills.johnsBill.bill_id);
			expect(Number(payload.total_amount)).toBe(1500);
			expect(Array.isArray(payload.bill_details)).toBeTrue();
			expect((payload.bill_details as unknown[]).length).toBe(2);
		});

		it("returns 404 for an unknown bill", async () => {
			const res = makeResponse();
			await BillController.getBillById(
				makeRequest({ params: { id: "999999" } }),
				asResponse(res)
			);

			expect(res.status).toHaveBeenCalledWith(404);
			expect(lastPayload(res)).toEqual({ error: "Bill not found" });
		});
	});

	describe("updateBill", () => {
		it("updates allowlisted fields and returns the recalculated bill", async () => {
			const res = makeResponse();
			await BillController.updateBill(
				makeRequest({
					params: { id: String(insertedData.bills.johnsBill.bill_id) },
					body: { discount: 42, paid_amount: 1200 }
				}),
				asResponse(res)
			);

			const payload = lastPayload(res);
			expect(Number(payload.discount)).toBe(42);
			expect(Number(payload.paid_amount)).toBe(1200);
		});

		it("returns 404 for an unknown bill", async () => {
			const res = makeResponse();
			await BillController.updateBill(
				makeRequest({
					params: { id: "999999" },
					body: { discount: 1 }
				}),
				asResponse(res)
			);

			expect(res.status).toHaveBeenCalledWith(404);
			expect(lastPayload(res)).toEqual({ error: "Bill not found" });
		});
	});
});
