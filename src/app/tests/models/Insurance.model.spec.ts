import InsuranceModel from "../../models/Insurance.model.js";
import { UpdateInsuranceCompanyDTO } from "../../utils/types/insurance.js";
import { TestData, dbHelper } from "../helpers/db.helper.js";
import { query } from "../../models/database/connection.js";

describe("InsuranceModel updateInsuranceCompany", () => {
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

	it("should update allowlisted columns only, ignoring crafted and unknown keys", async () => {
		const seeded = insertedData.insuranceCompanies[0];
		const payload = {
			insurance_id: seeded.insurance_id,
			name: "Renamed Insurer",
			// Crafted identifier injection attempt + unknown column:
			"name = $1, insurance_id = 999999 --": "pwned",
			unknown_column: "x"
		} as unknown as UpdateInsuranceCompanyDTO;

		const result = await InsuranceModel.updateInsuranceCompany(payload);

		expect(result).not.toBeNull();
		expect(result!.name).toBe("Renamed Insurer");
		expect(result!.insurance_id).toBe(seeded.insurance_id);
	});

	it("should return the existing company on an empty update without leaking a transaction", async () => {
		const seeded = insertedData.insuranceCompanies[0];

		const result = await InsuranceModel.updateInsuranceCompany({
			insurance_id: seeded.insurance_id,
		});

		expect(result).not.toBeNull();
		expect(result!.name).toBe(seeded.name);

		const { rows } = await query(
			"SELECT count(*) AS c FROM pg_stat_activity WHERE usename = current_user AND state = 'idle in transaction'"
		);
		expect(Number(rows[0].c)).toBe(0);
	});

	it("should not persist changes when pricelist validation fails", async () => {
		const seeded = insertedData.insuranceCompanies[0];

		let error: Error | null = null;
		try {
			await InsuranceModel.updateInsuranceCompany({
				insurance_id: seeded.insurance_id,
				name: "Should Not Persist",
				pricelist_id: 999999999,
			});
		} catch (e) {
			error = e as Error;
		}

		expect(error).not.toBeNull();
		expect(error!.message).toBe("Price list not found");

		const after = await InsuranceModel.getInsuranceCompanyById(
			seeded.insurance_id
		);
		expect(after!.name).toBe(seeded.name);
	});
});
