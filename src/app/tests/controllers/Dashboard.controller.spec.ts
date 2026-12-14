import type { Request, Response } from "express";
import DashboardController from "../../controllers/Dashboard.controller.js";
import { dbHelper } from "../helpers/db.helper.js";

// NOTE: src/app/services/dashboard.service.ts is a real service (the
// zero-byte file of that name lives under src/app/tests/services/).
// These specs exercise the controller -> service -> real DB path
// against the seeded fixtures; expected aggregates were scratch-probed.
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

function lastPayload(res: MockResponse) {
	return res.json.calls.mostRecent().args[0];
}

(process.env.NODE_ENV === "test" ? describe : xdescribe)(
	"DashboardController",
	() => {
		beforeEach(async () => {
			await dbHelper.clearDatabase();
			await dbHelper.seedDatabase();
		});

		it("getAdminStatistics returns seeded aggregates with 200", async () => {
			const res = makeResponse();
			await DashboardController.getAdminStatistics(
				{} as Request,
				asResponse(res)
			);

			expect(res.status).toHaveBeenCalledWith(200);
			const payload = lastPayload(res);
			// Only John has an open admission among actives with history.
			expect(payload.activePatientsCount).toBe(1);
			// Bills paid today (1000+800) + outside drug sales (50*40).
			expect(payload.todayRevenue).toBe(3800);
			// 1800 + 750 pharmacy profit - 12505.75 drug purchase costs.
			expect(payload.todayProfit).toBeCloseTo(-9955.75, 2);
			// Paracetamol (11 < 50 alert) + Aspirin (0 < 50); insulin stocked.
			expect(payload.lowStockItemsCount).toBe(2);
			// Paracetamol emergency shipment expires within 90 days.
			expect(payload.nearExpiryItemsCount).toBe(1);
			expect(payload.todayInsurancePayments).toBe(0);
		});

		it("getUserStatistics returns only the stock counters", async () => {
			const res = makeResponse();
			await DashboardController.getUserStatistics(
				{} as Request,
				asResponse(res)
			);

			expect(res.status).toHaveBeenCalledWith(200);
			const payload = lastPayload(res);
			expect(Object.keys(payload).sort()).toEqual([
				"lowStockItemsCount",
				"nearExpiryItemsCount"
			]);
			expect(payload.lowStockItemsCount).toBe(2);
			expect(payload.nearExpiryItemsCount).toBe(1);
		});

		it("getChartData returns 30 daily points ending today with todays totals", async () => {
			const res = makeResponse();
			await DashboardController.getChartData({} as Request, asResponse(res));

			expect(res.status).toHaveBeenCalledWith(200);
			const payload = lastPayload(res);
			expect(payload.length).toBe(30);
			expect(payload[0].revenue).toBe(0);
			expect(payload[0].profit).toBe(0);

			const last = payload[payload.length - 1];
			expect(last.patient_revenue).toBe(1800);
			expect(last.pharmacy_revenue).toBe(2000);
			expect(last.insurance_revenue).toBe(0);
			expect(last.revenue).toBe(3800);
			expect(last.patient_profit).toBe(1800);
			expect(last.pharmacy_profit).toBe(750);
			expect(last.profit).toBeCloseTo(-9955.75, 2);
		});
	}
);
