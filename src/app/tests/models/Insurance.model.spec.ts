import InsuranceModel from "../../models/Insurance.model.js";
import { UpdateInsuranceCompanyDTO } from "../../utils/types/insurance.js";
import { TestData, dbHelper } from "../helpers/db.helper.js";
import { query } from "../../models/database/connection.js";

const idleInTransactionCount = async (): Promise<number> => {
	const { rows } = await query(
		"SELECT COUNT(*)::int AS count FROM pg_stat_activity WHERE usename = current_user AND state = 'idle in transaction'"
	);
	return rows[0].count;
};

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
		const seeded = insertedData.insuranceCompanies.medicare;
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
		const seeded = insertedData.insuranceCompanies.medicare;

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
		const seeded = insertedData.insuranceCompanies.medicare;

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

	describe("createInsuranceCompany", () => {
		it("should not persist the company when pricelist validation fails", async () => {
			await expectAsync(
				InsuranceModel.createInsuranceCompany({
					name: "Rollback Insurer",
					pricelist_id: 999999,
				})
			).toBeRejectedWithError("Price list not found");

			const { rows } = await query(
				"SELECT COUNT(*)::int AS count FROM InsuranceCompany WHERE name = $1",
				["Rollback Insurer"]
			);
			expect(rows[0].count).toBe(0);
			expect(await idleInTransactionCount()).toBe(0);
		});
	});

	describe("deleteInsuranceCompany", () => {
		it("should delete a fresh company with no patients", async () => {
			const created = await InsuranceModel.createInsuranceCompany({
				name: "Deletable Insurer",
				pricelist_id: insertedData.priceLists.standard.pricelist_id,
			});

			const deleted = await InsuranceModel.deleteInsuranceCompany(
				created.insurance_id
			);

			expect(deleted).toBe(true);
			expect(
				await InsuranceModel.getInsuranceCompanyById(created.insurance_id)
			).toBeNull();
		});

		it("should reject deleting a company with existing patients", async () => {
			const seeded = insertedData.insuranceCompanies.medicare;

			await expectAsync(
				InsuranceModel.deleteInsuranceCompany(seeded.insurance_id)
			).toBeRejectedWithError(
				"Cannot delete insurance company with existing patients"
			);

			const after = await InsuranceModel.getInsuranceCompanyById(
				seeded.insurance_id
			);
			expect(after!.name).toBe(seeded.name);
		});
	});

	describe("createInsurancePayment", () => {
		const paymentDto = () => ({
			insurance_id: insertedData.insuranceCompanies.medicare.insurance_id,
			payment_amount: 12345,
			payment_from: "2024-01-01",
			payment_to: "2024-02-01",
			added_by_user_id: insertedData.users.admin.user_id,
		});

		it("should create a payment for a known company", async () => {
			const result = await InsuranceModel.createInsurancePayment(paymentDto());

			expect(result.payment_id).toBeGreaterThan(0);
			expect(result.insurance_id).toBe(paymentDto().insurance_id);
			expect(Number(result.payment_amount)).toBe(12345);
		});

		it("should reject when from-date is not before to-date", async () => {
			const dto = paymentDto();
			dto.payment_from = "2024-02-01";

			await expectAsync(
				InsuranceModel.createInsurancePayment(dto)
			).toBeRejectedWithError(
				"Payment from date must be before payment to date"
			);
			expect(await idleInTransactionCount()).toBe(0);
		});

		it("should reject an unknown insurance company", async () => {
			const dto = paymentDto();
			dto.insurance_id = 999999;

			await expectAsync(
				InsuranceModel.createInsurancePayment(dto)
			).toBeRejectedWithError("Insurance company not found");
			expect(await idleInTransactionCount()).toBe(0);
		});
	});

	describe("clearInsuranceBalance", () => {
		it("should update last_cleared_date for a past clear date", async () => {
			const seeded = insertedData.insuranceCompanies.medicare;

			const result = await InsuranceModel.clearInsuranceBalance(
				seeded.insurance_id,
				"2024-06-01"
			);

			expect(result.insurance_id).toBe(seeded.insurance_id);
			expect(
				new Date(result.last_cleared_date).toISOString().slice(0, 10)
			).toBe("2024-06-01");
		});

		it("should reject a future clear date without changes", async () => {
			const seeded = insertedData.insuranceCompanies.medicare;
			const before = await InsuranceModel.getInsuranceCompanyById(
				seeded.insurance_id
			);

			await expectAsync(
				InsuranceModel.clearInsuranceBalance(
					seeded.insurance_id,
					"2999-01-01"
				)
			).toBeRejectedWithError("Clear date cannot be in the future");

			const after = await InsuranceModel.getInsuranceCompanyById(
				seeded.insurance_id
			);
			expect(new Date(after!.last_cleared_date).toISOString()).toBe(
				new Date(before!.last_cleared_date).toISOString()
			);
			expect(await idleInTransactionCount()).toBe(0);
		});
	});

	describe("generateInsuranceReport", () => {
		it("should generate a summary for a known company", async () => {
			const seeded = insertedData.insuranceCompanies.medicare;

			const summary = await InsuranceModel.generateInsuranceReport({
				insurance_id: seeded.insurance_id,
				start_date: "2024-01-01",
				end_date: "2025-01-01",
			});

			expect(summary.insurance_id).toBe(seeded.insurance_id);
			expect(summary.insurance_name).toBe(seeded.name);
			expect(typeof summary.total_cost).toBe("number");
		});

		it("should reject an unknown insurance company without leaking", async () => {
			await expectAsync(
				InsuranceModel.generateInsuranceReport({
					insurance_id: 999999,
					start_date: "2024-01-01",
					end_date: "2025-01-01",
				})
			).toBeRejectedWithError("Insurance company not found");
			expect(await idleInTransactionCount()).toBe(0);
		});
	});

	describe("generatePatientReport", () => {
		const insuredPatientId = async (insuranceId: number): Promise<number> => {
			const { rows } = await query(
				"SELECT patient_id FROM Patient WHERE insurance_id = $1 ORDER BY patient_id LIMIT 1",
				[insuranceId]
			);
			return rows[0]?.patient_id ?? insertedData.patients.johnPatient.patient_id;
		};

		it("should generate a patient report for an insured patient", async () => {
			const seeded = insertedData.insuranceCompanies.medicare;
			const patientId = await insuredPatientId(seeded.insurance_id);

			const summary = await InsuranceModel.generatePatientReport({
				insurance_id: seeded.insurance_id,
				patient_id: patientId,
				start_date: "2024-01-01",
				end_date: "2025-01-01",
				include_drugs: true,
				include_cleared_items: false,
			});

			expect(summary.patient_id).toBe(patientId);
			expect(summary.insurance_name).toBe(seeded.name);
		});

		it("should reject a patient of a different insurance company", async () => {
			const seeded = insertedData.insuranceCompanies.medicare;
			const other = insertedData.insuranceCompanies.healthFirst;
			const patientId = await insuredPatientId(seeded.insurance_id);

			await expectAsync(
				InsuranceModel.generatePatientReport({
					insurance_id: other.insurance_id,
					patient_id: patientId,
					start_date: "2024-01-01",
					end_date: "2025-01-01",
					include_drugs: true,
					include_cleared_items: false,
				})
			).toBeRejectedWithError(
				"Patient not found or does not belong to this insurance company"
			);
			expect(await idleInTransactionCount()).toBe(0);
		});

		it("should reject an unknown insurance company without leaking", async () => {
			const seeded = insertedData.insuranceCompanies.medicare;
			const patientId = await insuredPatientId(seeded.insurance_id);

			await expectAsync(
				InsuranceModel.generatePatientReport({
					insurance_id: 999999,
					patient_id: patientId,
					start_date: "2024-01-01",
					end_date: "2025-01-01",
					include_drugs: true,
					include_cleared_items: false,
				})
			).toBeRejectedWithError("Insurance company not found");
			expect(await idleInTransactionCount()).toBe(0);
		});
	});

	// Arranges a bill-linked open admission for the seeded insured patient
	// plus a past last_cleared_date, so financial aggregations include it.
	const arrangeSarahBill = async (): Promise<number> => {
		const medicare = insertedData.insuranceCompanies.medicare;
		const sarah = insertedData.patients.sarahInsurance;
		await query(
			"UPDATE InsuranceCompany SET last_cleared_date = '2020-01-01' WHERE insurance_id = $1",
			[medicare.insurance_id]
		);
		const { rows } = await query(
			`INSERT INTO Bill (patient_id, total_amount, paid_amount, generated_at, issued_by_user_id)
			 VALUES ($1, 1000, 250, CURRENT_TIMESTAMP, $2) RETURNING bill_id`,
			[sarah.patient_id, insertedData.users.admin.user_id]
		);
		const billId = rows[0].bill_id as number;
		await query(
			"INSERT INTO PatientHistory (patient_id, bill_id, diagnosis, admission_time) VALUES ($1, $2, 'probe', CURRENT_TIMESTAMP)",
			[sarah.patient_id, billId]
		);
		return billId;
	};

	describe("getAllInsuranceCompanies", () => {
		it("should return seeded companies ordered by name with patient counts", async () => {
			const { rows, total } = await InsuranceModel.getAllInsuranceCompanies();

			expect(total).toBe(2);
			expect(rows.map((r) => r.name)).toEqual([
				"HealthFirst",
				"MediCare Insurance"
			]);
			const medicare = rows.find(
				(r) => r.insurance_id === insertedData.insuranceCompanies.medicare.insurance_id
			)!;
			expect(medicare.patient_count).toBe(1); // sarahInsurance
			const healthFirst = rows.find(
				(r) => r.insurance_id === insertedData.insuranceCompanies.healthFirst.insurance_id
			)!;
			expect(healthFirst.patient_count).toBe(0);
		});

		it("should filter by search text and honour pagination", async () => {
			const { rows, total } = await InsuranceModel.getAllInsuranceCompanies({
				q: "Medi",
				limit: 1,
				offset: 0
			});

			expect(total).toBe(1);
			expect(rows.length).toBe(1);
			expect(rows[0].name).toBe("MediCare Insurance");
		});
	});

	describe("getInsuranceCompanyById", () => {
		it("should return a company with patient_count and null for unknown ids", async () => {
			const medicare = await InsuranceModel.getInsuranceCompanyById(
				insertedData.insuranceCompanies.medicare.insurance_id
			);
			expect(medicare).not.toBeNull();
			expect(medicare!.name).toBe("MediCare Insurance");
			expect(medicare!.patient_count).toBe(1);

			expect(await InsuranceModel.getInsuranceCompanyById(999999)).toBeNull();
		});
	});

	describe("getPatientsByInsurance", () => {
		it("should return the seeded insured patient without an admission", async () => {
			const rows = await InsuranceModel.getPatientsByInsurance(
				insertedData.insuranceCompanies.medicare.insurance_id
			);

			expect(rows.length).toBe(1);
			expect(rows[0].patient_id).toBe(
				insertedData.patients.sarahInsurance.patient_id
			);
			expect(rows[0].insurance_card_id).toBe("INS123456");
			expect(rows[0].current_admission).toBeUndefined();
		});

		it("should include the current admission and outstanding amount once bill-linked", async () => {
			const billId = await arrangeSarahBill();

			const rows = await InsuranceModel.getPatientsByInsurance(
				insertedData.insuranceCompanies.medicare.insurance_id
			);

			expect(rows.length).toBe(1);
			expect(rows[0].current_admission).toBeDefined();
			expect(rows[0].current_admission!.bill_id).toBe(billId);
			expect(rows[0].current_admission!.total_amount).toBe(1000);
			expect(rows[0].current_admission!.paid_amount).toBe(250);
			expect(rows[0].current_admission!.outstanding_amount).toBe(750);
		});
	});

	describe("getAllInsurancePayments / deleteInsurancePayment", () => {
		it("should list payments with joins, filter by company, and delete by id", async () => {
			const medicarePayment = await InsuranceModel.createInsurancePayment({
				insurance_id: insertedData.insuranceCompanies.medicare.insurance_id,
				payment_amount: 500,
				payment_from: "2026-01-01",
				payment_to: "2026-02-01",
				added_by_user_id: insertedData.users.admin.user_id
			});
			const healthFirstPayment = await InsuranceModel.createInsurancePayment({
				insurance_id: insertedData.insuranceCompanies.healthFirst.insurance_id,
				payment_amount: 300,
				payment_from: "2026-01-01",
				payment_to: "2026-02-01",
				added_by_user_id: insertedData.users.admin.user_id
			});

			const all = await InsuranceModel.getAllInsurancePayments();
			expect(all.length).toBe(2);
			expect(
				all.every((p) => p.added_by_username === "admin")
			).toBeTrue();
			expect(
				all
					.map(
						(p) =>
							(p as unknown as { insurance_name?: string })
								.insurance_name
					)
					.sort()
			).toEqual(["HealthFirst", "MediCare Insurance"]);

			const filtered = await InsuranceModel.getAllInsurancePayments(
				insertedData.insuranceCompanies.medicare.insurance_id
			);
			expect(filtered.length).toBe(1);
			expect(filtered[0].payment_id).toBe(medicarePayment.payment_id);

			expect(
				await InsuranceModel.deleteInsurancePayment(medicarePayment.payment_id)
			).toBeTrue();
			const remaining = await InsuranceModel.getAllInsurancePayments();
			expect(remaining.length).toBe(1);
			expect(remaining[0].payment_id).toBe(healthFirstPayment.payment_id);
		});

		it("should return false when deleting an unknown payment", async () => {
			expect(await InsuranceModel.deleteInsurancePayment(999999)).toBeFalse();
		});
	});

	describe("getInsuranceStatistics", () => {
		it("should report seeded patient counts with zeroed financials", async () => {
			const stats = await InsuranceModel.getInsuranceStatistics(
				insertedData.insuranceCompanies.medicare.insurance_id
			);

			expect(stats.total_patients).toBe(1);
			expect(stats.active_patients).toBe(1);
			expect(stats.total_admissions).toBe(0);
			expect(stats.current_admissions).toBe(0);
			expect(stats.total_billed).toBe(0);
			expect(stats.total_insurance_payments).toBe(0);
			expect(stats.net_outstanding).toBe(0);
			expect(stats.payment_coverage_percentage).toBe(0);
		});

		it("should aggregate billed/paid/outstanding and payment coverage once bill-linked", async () => {
			await arrangeSarahBill();
			await InsuranceModel.createInsurancePayment({
				insurance_id: insertedData.insuranceCompanies.medicare.insurance_id,
				payment_amount: 500,
				payment_from: "2026-01-01",
				payment_to: "2026-02-01",
				added_by_user_id: insertedData.users.admin.user_id
			});

			const stats = await InsuranceModel.getInsuranceStatistics(
				insertedData.insuranceCompanies.medicare.insurance_id
			);

			expect(stats.total_admissions).toBe(1);
			expect(stats.current_admissions).toBe(1);
			expect(stats.total_billed).toBe(1000);
			expect(stats.total_paid).toBe(250);
			expect(stats.total_outstanding).toBe(750);
			expect(stats.total_insurance_payments).toBe(500);
			expect(stats.net_outstanding).toBe(250);
			expect(stats.payment_coverage_percentage).toBe(50);
		});
	});

	describe("getInsuranceOutstandingByPeriod", () => {
		it("should return zero when no bill-linked outstanding exists", async () => {
			const outstanding = await InsuranceModel.getInsuranceOutstandingByPeriod(
				insertedData.insuranceCompanies.medicare.insurance_id,
				"2024-01-01",
				"2030-12-31"
			);
			expect(outstanding).toBe(0);
		});

		it("should sum outstanding amounts for bills after the clear date in range", async () => {
			await arrangeSarahBill();

			const outstanding = await InsuranceModel.getInsuranceOutstandingByPeriod(
				insertedData.insuranceCompanies.medicare.insurance_id,
				"2024-01-01",
				"2030-12-31"
			);
			expect(outstanding).toBe(750);
		});
	});
});
