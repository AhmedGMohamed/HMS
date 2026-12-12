import { PatientModel } from "../../models/Patient.model.js";
import {
	CreatePatientDTO,
	UpdatePatientDTO
} from "../../utils/types/patients.js";
import { TestData, dbHelper } from "../helpers/db.helper.js";
import { query } from "../../models/database/connection.js";

describe("PatientModel", () => {
	let patientModel: PatientModel;
	let insertedData: TestData;

	beforeAll(async () => {
		// Ensure we're in test environment
		expect(process.env.NODE_ENV).toBe("test");
	});

	beforeEach(async () => {
		patientModel = new PatientModel();
		// Clear all patient-related data before each test
		await dbHelper.clearDatabase();
		insertedData = await dbHelper.seedDatabase();
	});

	describe("getAllPatients", () => {
		it("should return all patients", async () => {
			// Act
			const result = await patientModel.getAllPatients();

			// Assert
			expect(result.rows.length).toBe(3);
			expect(result.total).toBe(3);
			expect(result.rows).toContain(insertedData.patients[0]);
			expect(result.rows).toContain(insertedData.patients[1]);
		});

		it("should return empty array when no patients exist", async () => {
			await dbHelper.clearDatabase();
			const result = await patientModel.getAllPatients();
			expect(result.rows.length).toBe(0);
			expect(result.total).toBe(0);
		});
	});

	describe("getPatientById", () => {
		it("should return patient by id", async () => {
			// Arrange
			const seededPatient = insertedData.patients[0];

			// Act
			const result = await patientModel.getPatientById(
				seededPatient.patient_id
			);

			// Assert
			expect(result).not.toBeNull();
			expect(result!.name).toBe("John Patient");
			expect(result!.phone).toBe("1234567890");
		});

		it("should return null for non-existent patient", async () => {
			const result = await patientModel.getPatientById(999999);
			expect(result).toBeNull();
		});
	});

	describe("createPatient", () => {
		it("should create a new patient with minimal data", async () => {
			const patientData: CreatePatientDTO = {
				name: "Test Patient",
				national_id: "12345678901234",
				gender: "male" as const,
				payment_type: "cash" as const,
				quick_check: false,
				created_by_user_id: insertedData.users[0].user_id
			};

			const result = await patientModel.createPatient(patientData);
			const patient = "patient" in result ? result.patient : result;

			expect(patient.name).toBe("Test Patient");
			expect(patient.gender).toBe("male");
			expect(patient.payment_type).toBe("cash");
			expect(patient.quick_check).toBe(false);
		});

		it("should create a patient with full data", async () => {
			const patientData: CreatePatientDTO = {
				name: "Full Data Patient",
				national_id: "98765432109876",
				gender: "female" as const,
				phone: "9876543210",
				address: "456 Test St",
				payment_type: "insurance" as const,
				insurance_id: insertedData.insuranceCompanies[0].insurance_id,
				insurance_card_id: "INS123",
				guardian_info: {
					name: "Guardian Name",
					phone: "5555555555",
					address: "789 Guardian St",
					kinship: "Parent"
				},
				quick_check: false
			};

			const result = await patientModel.createPatient(patientData);
			const patient = "patient" in result ? result.patient : result;

			expect(patient.name).toBe("Full Data Patient");
			expect(patient.insurance_card_id).toBe("INS123");
			expect(patient.guardian_info).toEqual(patientData.guardian_info!);
		});

		it("should create and admit in one transaction when admit_patient is set", async () => {
			const patientData: CreatePatientDTO = {
				name: "Create Admit Patient",
				national_id: "55500000000001",
				gender: "female" as const,
				payment_type: "cash" as const,
				quick_check: false,
				created_by_user_id: insertedData.users[0].user_id,
				admit_patient: true,
				diagnosis: "Admitted via create",
				attending_doctors: [insertedData.doctors[0].doctor_id],
				attending_nurses: [insertedData.employees[2].employee_id]
			};

			const result = await patientModel.createPatient(patientData);

			expect("patient" in result).toBe(true);
			if (!("patient" in result)) return;
			expect(result.admission.diagnosis).toBe("Admitted via create");
			expect(result.bill.bill_id).toBeGreaterThan(0);
			const admission = await patientModel.getCurrentAdmission(result.patient.patient_id);
			expect(admission?.diagnosis).toBe("Admitted via create");
		});

		it("should roll back the patient insert when the admission fails", async () => {
			const patientData: CreatePatientDTO = {
				name: "Create Admit Rollback",
				national_id: "55500000000002",
				gender: "male" as const,
				payment_type: "cash" as const,
				quick_check: false,
				created_by_user_id: insertedData.users[0].user_id,
				admit_patient: true,
				diagnosis: "Admitted via create",
				attending_doctors: [999999],
				attending_nurses: [insertedData.employees[2].employee_id]
			};

			await expectAsync(patientModel.createPatient(patientData)).toBeRejectedWithError("Doctor not found");
			const countResult = await query(
				"SELECT COUNT(*)::int AS count FROM Patient WHERE national_id = $1",
				["55500000000002"]
			);
			expect(countResult.rows[0].count).toBe(0);
		});
	});

	describe("updatePatient", () => {
		it("should update allowlisted columns only, ignoring crafted and sensitive keys", async () => {
			const seeded = insertedData.patients[0];
			const payload = {
				patient_id: seeded.patient_id,
				phone: "5550001111",
				// Sensitive real columns — not in EDITABLE_COLUMNS:
				is_active: false,
				created_by_user_id: 999999,
				quick_check: true,
				// Crafted identifier injection attempt:
				"name = $1, is_active = false --": "pwned"
			} as unknown as UpdatePatientDTO;

			const result = await patientModel.updatePatient(payload);

			expect(result).not.toBeNull();
			expect(result!.phone).toBe("5550001111");
			expect(result!.name).toBe(seeded.name);
			expect(result!.is_active).toBe(seeded.is_active);
			expect(result!.created_by_user_id).toBe(seeded.created_by_user_id);
			expect(result!.quick_check).toBe(seeded.quick_check);
		});

		it("should still apply guardian_info updates and clear it when set to null", async () => {
			const seeded = insertedData.patients[0];
			const guardianInfo = {
				name: "New Guardian",
				phone: "1112223333",
				address: "1 Guardian Way",
				kinship: "Sibling"
			};

			const withGuardian = await patientModel.updatePatient({
				patient_id: seeded.patient_id,
				guardian_info: guardianInfo
			});
			expect(withGuardian!.guardian_info).toEqual(guardianInfo);

			const cleared = await patientModel.updatePatient({
				patient_id: seeded.patient_id,
				guardian_info: null
			} as unknown as UpdatePatientDTO);
			expect(cleared!.guardian_info).toBeNull();
		});

		it("should apply a diagnosis-only update to the open admission in the same transaction", async () => {
			const seeded = insertedData.patients[0];

			const result = await patientModel.updatePatient({
				patient_id: seeded.patient_id,
				diagnosis: "Updated diagnosis"
			});

			expect(result).not.toBeNull();
			const admission = await patientModel.getCurrentAdmission(
				seeded.patient_id
			);
			expect(admission!.diagnosis).toBe("Updated diagnosis");
		});

		it("should reject and persist nothing when diagnosis targets a patient who is not admitted", async () => {
			const seeded = insertedData.patients[1];

			await expectAsync(
				patientModel.updatePatient({
					patient_id: seeded.patient_id,
					phone: "5557778888",
					diagnosis: "Should not persist"
				})
			).toBeRejectedWithError("Patient is not currently admitted");

			const after = await patientModel.getPatientById(seeded.patient_id);
			expect(after!.phone).toBe(seeded.phone);
		});

		it("should roll back the patient update when attending-doctor assignment fails", async () => {
			const seeded = insertedData.patients[0];

			await expectAsync(
				patientModel.updatePatient({
					patient_id: seeded.patient_id,
					phone: "5559990000",
					attending_doctors: { add: [999999] }
				})
			).toBeRejectedWithError("Doctor with ID 999999 not found");

			const after = await patientModel.getPatientById(seeded.patient_id);
			expect(after!.phone).toBe(seeded.phone);
		});

		it("should not leak an open transaction on a no-field update", async () => {
			const seeded = insertedData.patients[0];

			const result = await patientModel.updatePatient({
				patient_id: seeded.patient_id
			});

			expect(result!.patient_id).toBe(seeded.patient_id);
			const { rows } = await query(
				"SELECT COUNT(*)::int AS c FROM pg_stat_activity WHERE usename = current_user AND state = 'idle in transaction'"
			);
			expect(rows[0].c).toBe(0);
		});
	});

	describe("admitPatient", () => {
		it("should admit a discharged patient with admission, bill and staff assignments", async () => {
			const seeded = insertedData.patients[1];
			// quick_check omitted on purpose: the auto-admission-services
			// path re-reads the current admission, which only works if it
			// runs on the transaction executor (uncommitted row).
			const result = await patientModel.admitPatient(
				{
					patient_id: seeded.patient_id,
					diagnosis: "Admitted for observation",
					attending_doctors: [insertedData.doctors[0].doctor_id],
					attending_nurses: [insertedData.employees[2].employee_id]
				},
				insertedData.users[0].user_id
			);

			expect(result.admission.diagnosis).toBe("Admitted for observation");
			expect(result.bill.bill_id).toBeDefined();
			const admission = await patientModel.getCurrentAdmission(
				seeded.patient_id
			);
			expect(admission!.patient_history_id).toBe(
				result.admission.patient_history_id
			);
			const after = await patientModel.getPatientById(seeded.patient_id);
			expect(after!.is_active).toBe(true);
		});

		it("should reject an unknown doctor and admit nothing", async () => {
			const seeded = insertedData.patients[1];

			await expectAsync(
				patientModel.admitPatient(
					{
						patient_id: seeded.patient_id,
						diagnosis: "Should not persist",
						attending_doctors: [999999],
						attending_nurses: []
					},
					insertedData.users[0].user_id
				)
			).toBeRejectedWithError("Doctor not found");

			expect(
				await patientModel.getCurrentAdmission(seeded.patient_id)
			).toBeNull();
		});

		it("should reject a second admission without leaking an open transaction", async () => {
			const seeded = insertedData.patients[0];

			await expectAsync(
				patientModel.admitPatient(
					{
						patient_id: seeded.patient_id,
						diagnosis: "Duplicate admission",
						attending_doctors: [insertedData.doctors[0].doctor_id],
						attending_nurses: []
					},
					insertedData.users[0].user_id
				)
			).toBeRejectedWithError("Patient is already admitted");

			const { rows } = await query(
				"SELECT COUNT(*)::int AS c FROM pg_stat_activity WHERE usename = current_user AND state = 'idle in transaction'"
			);
			expect(rows[0].c).toBe(0);
		});
	});

	describe("dischargePatient", () => {
		it("should discharge the admitted patient and return the final bill", async () => {
			const seeded = insertedData.patients[0];

			const result = await patientModel.dischargePatient({
				patient_id: seeded.patient_id,
				leave_reason: "improvement"
			});

			expect(result.patient.is_active).toBe(false);
			expect(result.finalBill.bill_id).toBeGreaterThan(0);
			expect(await patientModel.getCurrentAdmission(seeded.patient_id)).toBeNull();

			const { rows } = await query(
				"SELECT discharge_time, leave_reason FROM PatientHistory WHERE patient_id = $1 ORDER BY patient_history_id DESC LIMIT 1",
				[seeded.patient_id]
			);
			expect(rows[0].leave_reason).toBe("improvement");
			expect(rows[0].discharge_time).not.toBeNull();
		});

		it("should reject when the patient is not currently admitted", async () => {
			const seeded = insertedData.patients[1];

			await expectAsync(
				patientModel.dischargePatient({
					patient_id: seeded.patient_id,
					leave_reason: "improvement"
				})
			).toBeRejectedWithError("Patient is not currently admitted");

			const { rows } = await query(
				"SELECT COUNT(*)::int AS c FROM pg_stat_activity WHERE usename = current_user AND state = 'idle in transaction'"
			);
			expect(rows[0].c).toBe(0);
		});

		it("should reject when the patient does not exist", async () => {
			await expectAsync(
				patientModel.dischargePatient({
					patient_id: 999999,
					leave_reason: "improvement"
				})
			).toBeRejectedWithError("Patient not found");
		});
	});

	describe("searchPatients", () => {
		it("should find patients by exact name match", async () => {
			const result = await patientModel.searchPatients("John Patient");
			expect(result.length).toBe(1);
			expect(result[0].name).toBe("John Patient");
		});

		it("should find patients by partial name match", async () => {
			const result = await patientModel.searchPatients("John");
			expect(result.length).toBe(2);
			expect(result[0].name).toBe("John Patient");
		});

		it("should return empty array for no matches", async () => {
			const result = await patientModel.searchPatients("NonExistent");
			expect(result.length).toBe(0);
		});
	});

	describe("getPatientSuggestions", () => {

		it("should return suggestions starting with prefix", async () => {
			const result = await patientModel.getPatientSuggestions("Jo");
			
			expect(result.length).toBe(1); // Should find John using the prefix "Jo"
			expect(result.some((p) => p.name === "John Patient")).toBeTrue();
		});

		it("should return empty array for no matches", async () => {
			const result = await patientModel.getPatientSuggestions("Xyz");
			expect(result.length).toBe(0);
		});
	});

	// Clean up after all tests
	afterAll(async () => {
		await dbHelper.clearDatabase();
	});
});
