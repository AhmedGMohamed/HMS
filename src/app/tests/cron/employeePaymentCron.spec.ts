import type { CronJob } from "cron";
import employeePaymentCron from "../../cron/employeePaymentCron.js";
import { query, type QueryExecutor } from "../../models/database/connection.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";

// Import-safety (Slice 8): constructing/importing the singleton must
// not start timers; index.ts starts them explicitly after bootstrap.
interface CronInternals {
	dailyPaymentJob: CronJob;
	perPatientDismissalJob: CronJob;
	dailyAssignmentJob: CronJob;
}

function jobs(): CronJob[] {
	const internals = employeePaymentCron as unknown as CronInternals;
	return [
		internals.dailyPaymentJob,
		internals.perPatientDismissalJob,
		internals.dailyAssignmentJob
	];
}

(process.env.NODE_ENV === "test" ? describe : xdescribe)(
	"EmployeePaymentCron import safety",
	() => {
		afterEach(() => {
			employeePaymentCron.stop();
		});

		it("does not start any job on import/construction", () => {
			for (const job of jobs()) {
				expect(job.isActive).toBeFalse();
			}
		});

		it("start() activates all jobs and stop() deactivates them", () => {
			employeePaymentCron.start();
			for (const job of jobs()) {
				expect(job.isActive).toBeTrue();
			}

			employeePaymentCron.stop();
			for (const job of jobs()) {
				expect(job.isActive).toBeFalse();
			}
		});
	}
);

(process.env.NODE_ENV === "test" ? describe : xdescribe)(
	"EmployeePaymentCron dismissal window",
	() => {
		let insertedData: TestData;

		beforeEach(async () => {
			await dbHelper.clearDatabase();
			insertedData = await dbHelper.seedDatabase();
		});

		afterEach(() => {
			employeePaymentCron.stop();
		});

		function dismissalTx(): (exec: QueryExecutor) => Promise<void> {
			const fn = (
				employeePaymentCron as unknown as {
					processPerPatientDismissalPaymentsTx: (
						exec: QueryExecutor
					) => Promise<void>;
				}
			).processPerPatientDismissalPaymentsTx;
			return (exec) => fn.call(employeePaymentCron, exec);
		}

		it("creates no commission payments for discharges outside the last-hour window", async () => {
			// Seeded Bob was discharged a day ago — outside the 1h window.
			await dismissalTx()(query);

			const { rows } = await query(
				"SELECT COUNT(*)::int AS count FROM EmployeePayment WHERE payment_type = 'commission'"
			);
			expect(rows[0].count).toBe(0);
		});

		it("creates a commission payment for a just-discharged patient, marks assignments processed, and is idempotent", async () => {
			// Seeded doctor extra_amount is DECIMAL 0.00: the fixed
			// coercion falls back to per_patient_pay (100) for the rate.
			const john = insertedData.patients.johnPatient;
			const historyId =
				insertedData.patientHistories.johnPatient.patient_history_id;
			await query(
				"UPDATE PatientHistory SET bill_id = $1, discharge_time = CURRENT_TIMESTAMP WHERE patient_history_id = $2",
				[insertedData.bills.johnsBill.bill_id, historyId]
			);
			const { rows: admissionRows } = await query(
				"SELECT admission_time FROM PatientHistory WHERE patient_history_id = $1",
				[historyId]
			);
			// Prod derives the work-date window with toISOString (UTC).
			const admissionDate = new Date(
				admissionRows[0].admission_time as string
			)
				.toISOString()
				.split("T")[0];
			await query(
				`INSERT INTO DailyStaffAssignment
					(employee_id, patient_id, work_date, hours_worked)
				 VALUES ($1, $2, $3, 8)`,
				[
					insertedData.doctors.johnSmith.doctor_id,
					john.patient_id,
					admissionDate
				]
			);
			await dismissalTx()(query);

			// paid_amount 1000 * fallback rate (per_patient_pay 100) / 100.
			const { rows } = await query(
				"SELECT extra_amount FROM EmployeePayment WHERE employee_id = $1 AND payment_type = 'commission'",
				[insertedData.doctors.johnSmith.doctor_id]
			);
			expect(rows.length).toBe(1);
			expect(Number(rows[0].extra_amount)).toBe(1000);

			const { rows: assignmentRows } = await query(
				"SELECT payment_processed FROM DailyStaffAssignment WHERE employee_id = $1 AND patient_id = $2",
				[insertedData.doctors.johnSmith.doctor_id, john.patient_id]
			);
			expect(assignmentRows[0].payment_processed).toBeTrue();

			// Idempotent re-run: NOT EXISTS + processed flag prevent a
			// second commission for the same admission.
			await dismissalTx()(query);
			const { rows: afterRerun } = await query(
				"SELECT COUNT(*)::int AS count FROM EmployeePayment WHERE employee_id = $1 AND payment_type = 'commission'",
				[insertedData.doctors.johnSmith.doctor_id]
			);
			expect(afterRerun[0].count).toBe(1);
		});

		it("uses a positive extra_amount over per_patient_pay when present", async () => {
			const john = insertedData.patients.johnPatient;
			const historyId =
				insertedData.patientHistories.johnPatient.patient_history_id;
			await query(
				"UPDATE PatientHistory SET bill_id = $1, discharge_time = CURRENT_TIMESTAMP WHERE patient_history_id = $2",
				[insertedData.bills.johnsBill.bill_id, historyId]
			);
			const { rows: admissionRows } = await query(
				"SELECT admission_time FROM PatientHistory WHERE patient_history_id = $1",
				[historyId]
			);
			const admissionDate = new Date(
				admissionRows[0].admission_time as string
			)
				.toISOString()
				.split("T")[0];
			await query(
				`INSERT INTO DailyStaffAssignment
					(employee_id, patient_id, work_date, hours_worked)
				 VALUES ($1, $2, $3, 8)`,
				[
					insertedData.doctors.johnSmith.doctor_id,
					john.patient_id,
					admissionDate
				]
			);
			await query(
				"UPDATE Employee SET extra_amount = 50 WHERE employee_id = $1",
				[insertedData.doctors.johnSmith.doctor_id]
			);

			await dismissalTx()(query);

			const { rows } = await query(
				"SELECT extra_amount FROM EmployeePayment WHERE employee_id = $1 AND payment_type = 'commission'",
				[insertedData.doctors.johnSmith.doctor_id]
			);
			expect(rows.length).toBe(1);
			// paid 1000 * positive extra_amount 50 / 100 (not per_patient_pay 100).
			expect(Number(rows[0].extra_amount)).toBe(500);
		});

		it("skips payment but still marks processed for a negative per_patient_pay (no hourly reprocess)", async () => {
			const john = insertedData.patients.johnPatient;
			const historyId =
				insertedData.patientHistories.johnPatient.patient_history_id;
			await query(
				"UPDATE PatientHistory SET bill_id = $1, discharge_time = CURRENT_TIMESTAMP WHERE patient_history_id = $2",
				[insertedData.bills.johnsBill.bill_id, historyId]
			);
			const { rows: admissionRows } = await query(
				"SELECT admission_time FROM PatientHistory WHERE patient_history_id = $1",
				[historyId]
			);
			const admissionDate = new Date(
				admissionRows[0].admission_time as string
			)
				.toISOString()
				.split("T")[0];
			await query(
				`INSERT INTO DailyStaffAssignment
					(employee_id, patient_id, work_date, hours_worked)
				 VALUES ($1, $2, $3, 8)`,
				[
					insertedData.doctors.johnSmith.doctor_id,
					john.patient_id,
					admissionDate
				]
			);
			// Employee-branch eligibility (the doctor branch in the
			// staff query requires per_patient_pay > 0), then a
			// negative resolved rate via extra_amount 0.00 fallback.
			await query(
				"UPDATE Employee SET extra_payment_type = 'per_patient', per_patient_payment_type = 'percentage' WHERE employee_id = $1",
				[insertedData.doctors.johnSmith.doctor_id]
			);
			await query(
				"UPDATE Doctor SET per_patient_pay = -50 WHERE doctor_id = $1",
				[insertedData.doctors.johnSmith.doctor_id]
			);

			await dismissalTx()(query);

			const { rows } = await query(
				"SELECT COUNT(*)::int AS count FROM EmployeePayment WHERE employee_id = $1 AND payment_type = 'commission'",
				[insertedData.doctors.johnSmith.doctor_id]
			);
			expect(rows[0].count).toBe(0);

			const { rows: assignmentRows } = await query(
				"SELECT payment_processed FROM DailyStaffAssignment WHERE employee_id = $1 AND patient_id = $2",
				[insertedData.doctors.johnSmith.doctor_id, john.patient_id]
			);
			expect(assignmentRows[0].payment_processed).toBeTrue();

			// No infinite reprocess: staff query filters
			// payment_processed = FALSE, so a second pass is a no-op.
			await dismissalTx()(query);
			const { rows: afterRerun } = await query(
				"SELECT COUNT(*)::int AS count FROM EmployeePayment WHERE employee_id = $1 AND payment_type = 'commission'",
				[insertedData.doctors.johnSmith.doctor_id]
			);
			expect(afterRerun[0].count).toBe(0);
		});
	}
);
