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

		it("currently fails marking assignments processed after a just-discharged payment (adjudication: stray comma in UPDATE)", async () => {
			// Two prod bugs in processPerPatientDismissalPayment (see
			// counts-ledger.md adjudication): (1) seeded extra_amount
			// '0.00' (string) defeats the per_patient_pay fallback;
			// (2) the mark-processed UPDATE has a stray comma after
			// `patient_id = $2`, so PG syntax-errors after the payment
			// insert — under the prod withTransaction wrapper the whole
			// dismissal payment rolls back. Asserted here as current
			// behaviour so a fix flips this spec.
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
			// NOTE: seeded extra_amount is DECIMAL 0.00, which pg returns
			// as the truthy string "0.00" and defeats the prod fallback
			// `staff.extra_amount || staff.per_patient_pay` — recorded as
			// an adjudication candidate in counts-ledger.md. Arrange a
			// positive rate here so the window logic itself is covered.
			await query(
				"UPDATE Employee SET extra_amount = 100 WHERE employee_id = $1",
				[insertedData.doctors.johnSmith.doctor_id]
			);

			await expectAsync(dismissalTx()(query)).toBeRejectedWithError(
				/syntax error/
			);
		});
	}
);
