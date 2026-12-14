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
			// Rows carry joined columns (e.g. insurance_company_name), so
			// match the seeded subset instead of deep-equality containment.
			expect(result.rows).toContain(
				jasmine.objectContaining({
					patient_id: insertedData.patients.johnPatient.patient_id,
					name: insertedData.patients.johnPatient.name
				})
			);
			expect(result.rows).toContain(
				jasmine.objectContaining({
					patient_id: insertedData.patients.bobJohnson.patient_id,
					name: insertedData.patients.bobJohnson.name
				})
			);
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
			const seededPatient = insertedData.patients.johnPatient;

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
				created_by_user_id: insertedData.users.admin.user_id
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
				insurance_id: insertedData.insuranceCompanies.medicare.insurance_id,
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
				created_by_user_id: insertedData.users.admin.user_id,
				admit_patient: true,
				diagnosis: "Admitted via create",
				attending_doctors: [insertedData.doctors.johnSmith.doctor_id],
				attending_nurses: [insertedData.employees.maryBrown.employee_id]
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
				created_by_user_id: insertedData.users.admin.user_id,
				admit_patient: true,
				diagnosis: "Admitted via create",
				attending_doctors: [999999],
				attending_nurses: [insertedData.employees.maryBrown.employee_id]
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
			const seeded = insertedData.patients.johnPatient;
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
			const seeded = insertedData.patients.johnPatient;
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
			const seeded = insertedData.patients.johnPatient;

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
			const seeded = insertedData.patients.bobJohnson;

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
			const seeded = insertedData.patients.johnPatient;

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
			const seeded = insertedData.patients.johnPatient;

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
			const seeded = insertedData.patients.bobJohnson;
			// quick_check omitted on purpose: the auto-admission-services
			// path re-reads the current admission, which only works if it
			// runs on the transaction executor (uncommitted row).
			const result = await patientModel.admitPatient(
				{
					patient_id: seeded.patient_id,
					diagnosis: "Admitted for observation",
					attending_doctors: [insertedData.doctors.johnSmith.doctor_id],
					attending_nurses: [insertedData.employees.maryBrown.employee_id]
				},
				insertedData.users.admin.user_id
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
			const seeded = insertedData.patients.bobJohnson;

			await expectAsync(
				patientModel.admitPatient(
					{
						patient_id: seeded.patient_id,
						diagnosis: "Should not persist",
						attending_doctors: [999999],
						attending_nurses: []
					},
					insertedData.users.admin.user_id
				)
			).toBeRejectedWithError("Doctor not found");

			expect(
				await patientModel.getCurrentAdmission(seeded.patient_id)
			).toBeNull();
		});

		it("should reject a second admission without leaking an open transaction", async () => {
			const seeded = insertedData.patients.johnPatient;

			await expectAsync(
				patientModel.admitPatient(
					{
						patient_id: seeded.patient_id,
						diagnosis: "Duplicate admission",
						attending_doctors: [insertedData.doctors.johnSmith.doctor_id],
						attending_nurses: []
					},
					insertedData.users.admin.user_id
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
			const seeded = insertedData.patients.johnPatient;

			// Arrange a bill-linked admission, mirroring admitPatient
			// (which always creates a Bill and links PatientHistory.bill_id).
			// The seeded history is bill-less by construction (see A9a
			// investigation in counts-ledger.md), so link the seeded bill.
			await query(
				"UPDATE PatientHistory SET bill_id = $1 WHERE patient_id = $2 AND discharge_time IS NULL",
				[insertedData.bills.johnsBill.bill_id, seeded.patient_id]
			);

			const result = await patientModel.dischargePatient({
				patient_id: seeded.patient_id,
				leave_reason: "improvement"
			});

			expect(result.patient.is_active).toBe(false);
			expect(result.finalBill.bill_id).toBe(
				insertedData.bills.johnsBill.bill_id
			);
			expect(Number(result.finalBill.total_amount)).toBe(1500);
			expect(await patientModel.getCurrentAdmission(seeded.patient_id)).toBeNull();

			const { rows } = await query(
				"SELECT discharge_time, leave_reason FROM PatientHistory WHERE patient_id = $1 ORDER BY patient_history_id DESC LIMIT 1",
				[seeded.patient_id]
			);
			expect(rows[0].leave_reason).toBe("improvement");
			expect(rows[0].discharge_time).not.toBeNull();
		});

		it("should reject when the patient is not currently admitted", async () => {
			const seeded = insertedData.patients.bobJohnson;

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

	describe("addServiceToPatient", () => {
		it("should add a once service with its bill detail at the admission pricelist price", async () => {
			const seeded = insertedData.patients.bobJohnson;
			await patientModel.admitPatient(
				{
					patient_id: seeded.patient_id,
					diagnosis: "Service add admission",
					attending_doctors: [insertedData.doctors.johnSmith.doctor_id],
					attending_nurses: [insertedData.employees.maryBrown.employee_id]
				},
				insertedData.users.admin.user_id
			);
			// services.medicalCheck is a "once" service priced at 100 on every pricelist
			const service = insertedData.services.medicalCheck;

			const result = await patientModel.addServiceToPatient(
				seeded.patient_id,
				service.service_id,
				insertedData.users.admin.user_id
			);

			expect(result.service.service_id).toBe(service.service_id);
			expect(Number(result.billDetail.unit_price)).toBe(100);

			const aps = await query(
				"SELECT active_service_id, is_active FROM ActivePatientService WHERE patient_id = $1 AND service_id = $2 ORDER BY active_service_id DESC LIMIT 1",
				[seeded.patient_id, service.service_id]
			);
			expect(aps.rows[0].is_active).toBe(false);

			const { rows } = await query(
				"SELECT COUNT(*)::int AS c FROM BillDetail WHERE active_service_id = $1",
				[aps.rows[0].active_service_id]
			);
			expect(rows[0].c).toBe(1);
		});

		it("should reject an unknown service without leaking a transaction", async () => {
			const seeded = insertedData.patients.bobJohnson;
			await patientModel.admitPatient(
				{
					patient_id: seeded.patient_id,
					diagnosis: "Service add admission",
					attending_doctors: [insertedData.doctors.johnSmith.doctor_id],
					attending_nurses: [insertedData.employees.maryBrown.employee_id]
				},
				insertedData.users.admin.user_id
			);
			const before = await query(
				"SELECT COUNT(*)::int AS c FROM ActivePatientService WHERE patient_id = $1",
				[seeded.patient_id]
			);

			await expectAsync(
				patientModel.addServiceToPatient(
					seeded.patient_id,
					999999,
					insertedData.users.admin.user_id
				)
			).toBeRejectedWithError("Service not found");

			const after = await query(
				"SELECT COUNT(*)::int AS c FROM ActivePatientService WHERE patient_id = $1",
				[seeded.patient_id]
			);
			expect(after.rows[0].c).toBe(before.rows[0].c);

			const { rows } = await query(
				"SELECT COUNT(*)::int AS c FROM pg_stat_activity WHERE usename = current_user AND state = 'idle in transaction'"
			);
			expect(rows[0].c).toBe(0);
		});
	});

	describe("stopServiceForPatient", () => {
		it("should deactivate an active service and stamp its end date", async () => {
			const seeded = insertedData.patients.bobJohnson;
			await patientModel.admitPatient(
				{
					patient_id: seeded.patient_id,
					diagnosis: "Service stop admission",
					attending_doctors: [insertedData.doctors.johnSmith.doctor_id],
					attending_nurses: [insertedData.employees.maryBrown.employee_id]
				},
				insertedData.users.admin.user_id
			);
			// services.roomService is a daily service, so the row starts active
			await patientModel.addServiceToPatient(
				seeded.patient_id,
				insertedData.services.roomService.service_id,
				insertedData.users.admin.user_id
			);

			const apsRows = await query(
				"SELECT active_service_id FROM ActivePatientService WHERE patient_id = $1 AND service_id = $2 ORDER BY active_service_id DESC LIMIT 1",
				[seeded.patient_id, insertedData.services.roomService.service_id]
			);
			const apsId = apsRows.rows[0].active_service_id;

			await patientModel.stopServiceForPatient(seeded.patient_id, apsId);

			const { rows } = await query(
				"SELECT is_active, end_date FROM ActivePatientService WHERE active_service_id = $1",
				[apsId]
			);
			expect(rows[0].is_active).toBe(false);
			expect(rows[0].end_date).not.toBeNull();
		});

		it("should reject an unknown active service without leaking a transaction", async () => {
			const seeded = insertedData.patients.bobJohnson;

			await expectAsync(
				patientModel.stopServiceForPatient(seeded.patient_id, 999999)
			).toBeRejectedWithError("Active service not found");

			const { rows } = await query(
				"SELECT COUNT(*)::int AS c FROM pg_stat_activity WHERE usename = current_user AND state = 'idle in transaction'"
			);
			expect(rows[0].c).toBe(0);
		});
	});

	describe("removeServiceFromPatient", () => {
		it("should delete the service and its bill detail and void its payments", async () => {
			const seeded = insertedData.patients.bobJohnson;
			await patientModel.admitPatient(
				{
					patient_id: seeded.patient_id,
					diagnosis: "Service remove admission",
					attending_doctors: [insertedData.doctors.johnSmith.doctor_id],
					attending_nurses: [insertedData.employees.maryBrown.employee_id]
				},
				insertedData.users.admin.user_id
			);
			const admission = await patientModel.getCurrentAdmission(
				seeded.patient_id
			);
			await patientModel.addServiceToPatient(
				seeded.patient_id,
				insertedData.services.medicalCheck.service_id,
				insertedData.users.admin.user_id
			);
			const apsRows = await query(
				"SELECT active_service_id FROM ActivePatientService WHERE patient_id = $1 AND service_id = $2 ORDER BY active_service_id DESC LIMIT 1",
				[seeded.patient_id, insertedData.services.medicalCheck.service_id]
			);
			const apsId = apsRows.rows[0].active_service_id;

			const pay = await query(
				`INSERT INTO EmployeePayment (
					employee_id, payment_amount, payment_type, extra_amount,
					is_paid, is_void, paid_by_user_id
				 ) VALUES ($1, 100, 'service', 100, false, false, $2)
				 RETURNING payment_id`,
				[
					insertedData.doctors.johnSmith.doctor_id,
					insertedData.users.admin.user_id
				]
			);
			await query(
				`INSERT INTO EmployeePaymentPatient (
					payment_id, patient_id, patient_history_id, work_date,
					hours_worked, payment_amount, payment_type, active_service_id
				 ) VALUES ($1, $2, $3, '2026-01-01', 0, 100, 'service', $4)`,
				[
					pay.rows[0].payment_id,
					seeded.patient_id,
					admission!.patient_history_id,
					apsId
				]
			);

			await patientModel.removeServiceFromPatient(seeded.patient_id, apsId);

			const detail = await query(
				"SELECT COUNT(*)::int AS c FROM BillDetail WHERE active_service_id = $1",
				[apsId]
			);
			expect(detail.rows[0].c).toBe(0);
			const aps = await query(
				"SELECT COUNT(*)::int AS c FROM ActivePatientService WHERE active_service_id = $1",
				[apsId]
			);
			expect(aps.rows[0].c).toBe(0);
			const payment = await query(
				"SELECT is_void FROM EmployeePayment WHERE payment_id = $1",
				[pay.rows[0].payment_id]
			);
			expect(payment.rows[0].is_void).toBe(true);
		});

		it("should reject an unknown patient service without leaking a transaction", async () => {
			const seeded = insertedData.patients.bobJohnson;
			await patientModel.admitPatient(
				{
					patient_id: seeded.patient_id,
					diagnosis: "Service remove admission",
					attending_doctors: [insertedData.doctors.johnSmith.doctor_id],
					attending_nurses: [insertedData.employees.maryBrown.employee_id]
				},
				insertedData.users.admin.user_id
			);

			await expectAsync(
				patientModel.removeServiceFromPatient(seeded.patient_id, 999999)
			).toBeRejectedWithError("Patient service not found");

			const { rows } = await query(
				"SELECT COUNT(*)::int AS c FROM pg_stat_activity WHERE usename = current_user AND state = 'idle in transaction'"
			);
			expect(rows[0].c).toBe(0);
		});
	});

	describe("addDrugToPatientBill", () => {
		it("should add a bill detail for an admitted patient", async () => {
			const seeded = insertedData.patients.bobJohnson;
			const admitted = await patientModel.admitPatient(
				{
					patient_id: seeded.patient_id,
					diagnosis: "Drug bill admission",
					attending_doctors: [insertedData.doctors.johnSmith.doctor_id],
					attending_nurses: [insertedData.employees.maryBrown.employee_id]
				},
				insertedData.users.admin.user_id
			);
			const shipmentId = insertedData.drugShipments.paracetamolMainWarehouse.shipment_id;

			await patientModel.addDrugToPatientBill(seeded.patient_id, shipmentId, 2, 50);

			const { rows } = await query(
				"SELECT COUNT(*)::int AS c FROM BillDetail WHERE bill_id = $1 AND drug_shipment_id = $2 AND quantity = 2",
				[admitted.admission.bill_id, shipmentId]
			);
			expect(rows[0].c).toBe(1);
		});

		it("should reject for a patient that is not admitted without leaking a transaction", async () => {
			const shipmentId = insertedData.drugShipments.paracetamolMainWarehouse.shipment_id;

			await expectAsync(
				patientModel.addDrugToPatientBill(999999, shipmentId, 1, 10)
			).toBeRejectedWithError("Patient is not currently admitted");

			const { rows } = await query(
				"SELECT COUNT(*)::int AS c FROM pg_stat_activity WHERE usename = current_user AND state = 'idle in transaction'"
			);
			expect(rows[0].c).toBe(0);
		});
	});

	describe("removeDrugFromPatient", () => {
		it("should remove the usage and transaction and restore shipment quantity", async () => {
			const seeded = insertedData.patients.bobJohnson;
			await patientModel.admitPatient(
				{
					patient_id: seeded.patient_id,
					diagnosis: "Drug remove admission",
					attending_doctors: [insertedData.doctors.johnSmith.doctor_id],
					attending_nurses: [insertedData.employees.maryBrown.employee_id]
				},
				insertedData.users.admin.user_id
			);
			// drugUsages.newlyPrescribed belongs to patients.bobJohnson
			const usage = insertedData.drugUsages.newlyPrescribed;
			const before = await query(
				"SELECT ds.quantity AS shipment_qty, dt.quantity AS transaction_qty, dt.shipment_id FROM DrugUsage du JOIN DrugTransaction dt ON du.transaction_id = dt.transaction_id JOIN DrugShipment ds ON dt.shipment_id = ds.shipment_id WHERE du.usage_id = $1",
				[usage.usage_id]
			);
			expect(before.rows.length).toBe(1);

			await patientModel.removeDrugFromPatient(seeded.patient_id, usage.usage_id);

			const usageCount = await query(
				"SELECT COUNT(*)::int AS c FROM DrugUsage WHERE usage_id = $1",
				[usage.usage_id]
			);
			expect(usageCount.rows[0].c).toBe(0);

			const txCount = await query(
				"SELECT COUNT(*)::int AS c FROM DrugTransaction WHERE transaction_id = $1",
				[usage.transaction_id]
			);
			expect(txCount.rows[0].c).toBe(0);

			const after = await query("SELECT quantity FROM DrugShipment WHERE shipment_id = $1", [
				before.rows[0].shipment_id
			]);
			expect(Number(after.rows[0].quantity)).toBe(
				Number(before.rows[0].shipment_qty) + Number(before.rows[0].transaction_qty)
			);
		});

		it("should reject an unknown usage without leaking a transaction", async () => {
			const seeded = insertedData.patients.bobJohnson;
			await patientModel.admitPatient(
				{
					patient_id: seeded.patient_id,
					diagnosis: "Drug remove admission",
					attending_doctors: [insertedData.doctors.johnSmith.doctor_id],
					attending_nurses: [insertedData.employees.maryBrown.employee_id]
				},
				insertedData.users.admin.user_id
			);

			await expectAsync(
				patientModel.removeDrugFromPatient(seeded.patient_id, 999999123)
			).toBeRejectedWithError("Drug usage not found");

			const { rows } = await query(
				"SELECT COUNT(*)::int AS c FROM pg_stat_activity WHERE usename = current_user AND state = 'idle in transaction'"
			);
			expect(rows[0].c).toBe(0);
		});
	});

	describe("addMedicalSupplyToPatient", () => {
		it("should decrement shipment, create usage/transaction/bill detail", async () => {
			const seeded = insertedData.patients.bobJohnson;
			await patientModel.admitPatient(
				{
					patient_id: seeded.patient_id,
					diagnosis: "Supply add admission",
					attending_doctors: [insertedData.doctors.johnSmith.doctor_id],
					attending_nurses: [insertedData.employees.maryBrown.employee_id]
				},
				insertedData.users.admin.user_id
			);
			const shipment = insertedData.medicalSupplyShipments.syringeMainWarehouse;
			const before = await query(
				"SELECT quantity FROM MedicalSupplyShipment WHERE shipment_id = $1",
				[shipment.shipment_id]
			);

			const result = await patientModel.addMedicalSupplyToPatient(
				seeded.patient_id,
				shipment.supply_id,
				shipment.shipment_id,
				2,
				30,
				insertedData.users.admin.user_id
			);

			expect(result.usage_id).toBeGreaterThan(0);
			expect(result.bill_detail_id).toBeGreaterThan(0);
			expect(result.transaction_id).toBeGreaterThan(0);

			const after = await query(
				"SELECT quantity FROM MedicalSupplyShipment WHERE shipment_id = $1",
				[shipment.shipment_id]
			);
			expect(Number(after.rows[0].quantity)).toBe(Number(before.rows[0].quantity) - 2);

			const { rows } = await query(
				"SELECT COUNT(*)::int AS c FROM BillDetail WHERE bill_detail_id = $1",
				[result.bill_detail_id]
			);
			expect(rows[0].c).toBe(1);
		});

		it("should reject an unknown supply without changing shipment quantity", async () => {
			const seeded = insertedData.patients.bobJohnson;
			await patientModel.admitPatient(
				{
					patient_id: seeded.patient_id,
					diagnosis: "Supply add admission",
					attending_doctors: [insertedData.doctors.johnSmith.doctor_id],
					attending_nurses: [insertedData.employees.maryBrown.employee_id]
				},
				insertedData.users.admin.user_id
			);
			const shipment = insertedData.medicalSupplyShipments.syringeMainWarehouse;
			const before = await query(
				"SELECT quantity FROM MedicalSupplyShipment WHERE shipment_id = $1",
				[shipment.shipment_id]
			);

			await expectAsync(
				patientModel.addMedicalSupplyToPatient(
					seeded.patient_id,
					999999,
					shipment.shipment_id,
					1,
					10,
					insertedData.users.admin.user_id
				)
			).toBeRejectedWithError("Medical supply not found");

			const after = await query(
				"SELECT quantity FROM MedicalSupplyShipment WHERE shipment_id = $1",
				[shipment.shipment_id]
			);
			expect(Number(after.rows[0].quantity)).toBe(Number(before.rows[0].quantity));

			const { rows } = await query(
				"SELECT COUNT(*)::int AS c FROM pg_stat_activity WHERE usename = current_user AND state = 'idle in transaction'"
			);
			expect(rows[0].c).toBe(0);
		});
	});

	describe("removeMedicalSupplyFromPatient", () => {
		it("should reverse an added supply: usage, transaction and bill detail removed, quantity restored", async () => {
			const seeded = insertedData.patients.bobJohnson;
			await patientModel.admitPatient(
				{
					patient_id: seeded.patient_id,
					diagnosis: "Supply remove admission",
					attending_doctors: [insertedData.doctors.johnSmith.doctor_id],
					attending_nurses: [insertedData.employees.maryBrown.employee_id]
				},
				insertedData.users.admin.user_id
			);
			const shipment = insertedData.medicalSupplyShipments.syringeMainWarehouse;
			const before = await query(
				"SELECT quantity FROM MedicalSupplyShipment WHERE shipment_id = $1",
				[shipment.shipment_id]
			);

			const added = await patientModel.addMedicalSupplyToPatient(
				seeded.patient_id,
				shipment.supply_id,
				shipment.shipment_id,
				2,
				30,
				insertedData.users.admin.user_id
			);

			await patientModel.removeMedicalSupplyFromPatient(
				seeded.patient_id,
				added.usage_id,
				insertedData.users.admin.user_id
			);

			const usageCount = await query(
				"SELECT COUNT(*)::int AS c FROM MedicalSupplyUsage WHERE usage_id = $1",
				[added.usage_id]
			);
			expect(usageCount.rows[0].c).toBe(0);

			const txCount = await query(
				"SELECT COUNT(*)::int AS c FROM MedicalSupplyTransaction WHERE transaction_id = $1",
				[added.transaction_id]
			);
			expect(txCount.rows[0].c).toBe(0);

			const detailCount = await query(
				"SELECT COUNT(*)::int AS c FROM BillDetail WHERE bill_detail_id = $1",
				[added.bill_detail_id]
			);
			expect(detailCount.rows[0].c).toBe(0);

			const after = await query(
				"SELECT quantity FROM MedicalSupplyShipment WHERE shipment_id = $1",
				[shipment.shipment_id]
			);
			expect(Number(after.rows[0].quantity)).toBe(Number(before.rows[0].quantity));
		});

		it("should reject an unknown usage without leaking a transaction", async () => {
			await expectAsync(
				patientModel.removeMedicalSupplyFromPatient(
					insertedData.patients.bobJohnson.patient_id,
					999999123,
					insertedData.users.admin.user_id
				)
			).toBeRejectedWithError("Medical supply usage not found for this patient");

			const { rows } = await query(
				"SELECT COUNT(*)::int AS c FROM pg_stat_activity WHERE usename = current_user AND state = 'idle in transaction'"
			);
			expect(rows[0].c).toBe(0);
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
