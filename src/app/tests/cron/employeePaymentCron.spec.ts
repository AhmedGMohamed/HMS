import type { CronJob } from "cron";
import employeePaymentCron from "../../cron/employeePaymentCron.js";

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
