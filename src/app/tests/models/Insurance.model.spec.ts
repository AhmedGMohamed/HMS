import InsuranceModel from "../../models/Insurance.model.js";
import { UpdateInsuranceCompanyDTO } from "../../utils/types/insurance.js";
import { TestData, dbHelper } from "../helpers/db.helper.js";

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
});
