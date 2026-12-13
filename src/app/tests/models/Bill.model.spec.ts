import BillModel from "../../models/Bill.model.js";
import { Bill } from "../../utils/types/billing.js";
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
});
