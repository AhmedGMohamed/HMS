import BillModel from "../../models/Bill.model.js";
import { Bill } from "../../utils/types/billing.js";
import { query } from "../../models/database/connection.js";
import { TestData, dbHelper } from "../helpers/db.helper.js";

describe("BillModel updateBill", () => {
	let insertedData: TestData;

	beforeAll(async () => {
		expect(process.env.NODE_ENV).toBe("test");
	});

	beforeEach(async () => {
		await dbHelper.clearDatabase();
		insertedData = await dbHelper.seedDatabase();
	});

	afterAll(async () => {
		await dbHelper.clearDatabase();
	});

	it("should update allowlisted columns only, ignoring server-managed and crafted keys", async () => {
		const seeded = insertedData.bills.johnsBill;
		const payload = {
			discount: 42,
			paid_amount: 1200,
			// Server-managed columns — not in EDITABLE_COLUMNS:
			patient_id: 999999,
			total_amount: 999999,
			issued_by_user_id: 999999,
			// Crafted identifier injection attempt:
			"discount = 0, patient_id = 999999 --": "pwned"
		} as unknown as Partial<Bill>;

		const result = await BillModel.updateBill(seeded.bill_id, payload);

		expect(result).not.toBeNull();
		expect(Number(result!.discount)).toBe(42);
		expect(Number(result!.paid_amount)).toBe(1200);
		expect(result!.patient_id).toBe(seeded.patient_id);
		expect(Number(result!.total_amount)).not.toBe(999999);
		expect(result!.issued_by_user_id).toBe(seeded.issued_by_user_id);
	});

	it("should leave the bill untouched when given only non-allowlisted keys", async () => {
		const seeded = insertedData.bills.johnsBill;
		const payload = {
			patient_id: 999999,
			total_amount: 1,
			"discount = 0, patient_id = 999999 --": "pwned"
		} as unknown as Partial<Bill>;

		const result = await BillModel.updateBill(seeded.bill_id, payload);

		expect(result).not.toBeNull();
		expect(result!.patient_id).toBe(seeded.patient_id);
		expect(Number(result!.discount)).toBe(Number(seeded.discount));
	});

	describe("getBillById", () => {
		it("should return the seeded bill with its joined bill_details", async () => {
			const seeded = insertedData.bills.johnsBill;

			const result = await BillModel.getBillById(seeded.bill_id);

			expect(result).not.toBeNull();
			expect(result!.patient_id).toBe(seeded.patient_id);
			expect(Number(result!.total_amount)).toBe(1500);
			expect(Number(result!.paid_amount)).toBe(1000);
			const details = result!.bill_details ?? [];
			expect(details.length).toBe(2);
			expect(
				details.some((d) => d.service_name === "ICU Care")
			).toBeTrue();
			expect(details.some((d) => d.drug_name === "Paracetamol")).toBeTrue();
		});

		it("should return null for an unknown bill", async () => {
			expect(await BillModel.getBillById(999999)).toBeNull();
		});
	});

	describe("recalculateTotal", () => {
		it("should restore a corrupted percentage-discount bill total", async () => {
			const billId = insertedData.bills.johnsBill.bill_id;
			await query("UPDATE Bill SET total_amount = 9999 WHERE bill_id = $1", [
				billId
			]);

			await BillModel.recalculateTotal(billId);

			const updated = await BillModel.getBillById(billId);
			// services 1000 + drugs 10 + tests 120 = 1130; 10% discount ->
			// 1017; VAT 5% on (1017+50) = 53.35; +50 admin = 1120.35.
			expect(Number(updated!.total_amount)).toBeCloseTo(1120.35, 2);
		});

		it("should restore a corrupted fixed-discount bill total", async () => {
			const billId = insertedData.bills.bobsBill.bill_id;
			await query("UPDATE Bill SET total_amount = 9999 WHERE bill_id = $1", [
				billId
			]);

			await BillModel.recalculateTotal(billId);

			const updated = await BillModel.getBillById(billId);
			// services 100 - fixed 100 = 0; VAT 5% on (0+25) = 1.25; +25 = 26.25.
			expect(Number(updated!.total_amount)).toBeCloseTo(26.25, 2);
		});

		it("should resolve as a no-op for an unknown bill", async () => {
			await BillModel.recalculateTotal(999999);

			const { rows } = await query(
				"SELECT COUNT(*)::int AS count FROM Bill"
			);
			expect(rows[0].count).toBe(2);
		});
	});
});
