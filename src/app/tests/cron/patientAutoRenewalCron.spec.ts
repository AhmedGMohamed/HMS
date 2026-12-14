import type { CronJob } from "cron";
import { PatientAutoRenewalCron } from "../../cron/patientAutoRenewalCron.js";
import { query } from "../../models/database/connection.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";

// DB-backed cron specs (Slice 8): the renewal worker is driven with an
// injected clock so the Africa/Cairo SQL windows in
// processServiceRenewals are deterministic.
interface CronInternals {
	serviceRenewalJob: CronJob;
	drugAdministrationJob: CronJob;
	medicalSupplyAdministrationJob: CronJob;
}

function jobsOf(cron: PatientAutoRenewalCron): CronJob[] {
	const internals = cron as unknown as CronInternals;
	return [
		internals.serviceRenewalJob,
		internals.drugAdministrationJob,
		internals.medicalSupplyAdministrationJob
	];
}

async function latestServiceDetail(billId: number, serviceId: number) {
	const { rows } = await query(
		`SELECT quantity, unit_price FROM BillDetail
		 WHERE bill_id = $1 AND service_id = $2 ORDER BY bill_detail_id DESC LIMIT 1`,
		[billId, serviceId]
	);
	return rows[0] as { quantity: number; unit_price: string } | undefined;
}

async function lastRenewedText(activeServiceId: number): Promise<string> {
	const { rows } = await query(
		"SELECT last_renewed::text AS lr FROM ActivePatientService WHERE active_service_id = $1",
		[activeServiceId]
	);
	return rows[0].lr as string;
}

(process.env.NODE_ENV === "test" ? describe : xdescribe)(
	"PatientAutoRenewalCron",
	() => {
		let insertedData: TestData;

		beforeEach(async () => {
			await dbHelper.clearDatabase();
			insertedData = await dbHelper.seedDatabase();
		});

		it("does not start any job on construction or import", () => {
			const fresh = new PatientAutoRenewalCron();
			for (const job of jobsOf(fresh)) {
				expect(job.isActive).toBeFalse();
			}
		});

		// Links John's seeded history to his seeded bill + the standard
		// pricelist and pins both auto-renewing services to a fixed start.
		async function arrangeRenewal() {
			const johnId = insertedData.patients.johnPatient.patient_id;
			await query(
				"UPDATE PatientHistory SET bill_id = $1, pricelist_id = $2 WHERE patient_id = $3 AND discharge_time IS NULL",
				[
					insertedData.bills.johnsBill.bill_id,
					insertedData.priceLists.standard.pricelist_id,
					johnId
				]
			);
			await query(
				`UPDATE ActivePatientService
				 SET start_date = '2026-01-01 08:00:00', last_renewed = NULL
				 WHERE patient_id = $1 AND service_id IN ($2, $3)`,
				[
					johnId,
					insertedData.services.roomService.service_id,
					insertedData.services.monitoring.service_id
				]
			);
		}

		it("renews a due daily service by whole Cairo calendar days", async () => {
			await arrangeRenewal();
			await query(
				"UPDATE ActivePatientService SET is_active = false WHERE patient_id = $1 AND service_id = $2",
				[
					insertedData.patients.johnPatient.patient_id,
					insertedData.services.monitoring.service_id
				]
			);
			const cron = new PatientAutoRenewalCron(
				() => new Date("2026-01-03T12:30:00+02:00")
			);

			await cron.processServiceRenewals();

			const detail = await latestServiceDetail(
				insertedData.bills.johnsBill.bill_id,
				insertedData.services.roomService.service_id
			);
			expect(detail).toBeDefined();
			expect(detail!.quantity).toBe(2);
			expect(
				await lastRenewedText(
					insertedData.activePatientServices.johnRoomService
						.active_service_id
				)
			).toContain("2026-01-03 08:00:00");
			// Bill total is recomputed from details: seeded 1010 + 2*100.
			const { rows } = await query(
				"SELECT total_amount FROM Bill WHERE bill_id = $1",
				[insertedData.bills.johnsBill.bill_id]
			);
			expect(Number(rows[0].total_amount)).toBeCloseTo(1210, 2);
		});

		it("does not renew a daily service before the noon Cairo cutoff", async () => {
			await arrangeRenewal();
			await query(
				"UPDATE ActivePatientService SET is_active = false WHERE patient_id = $1 AND service_id = $2",
				[
					insertedData.patients.johnPatient.patient_id,
					insertedData.services.monitoring.service_id
				]
			);
			const cron = new PatientAutoRenewalCron(
				() => new Date("2026-01-01T11:00:00+02:00")
			);

			await cron.processServiceRenewals();

			const detail = await latestServiceDetail(
				insertedData.bills.johnsBill.bill_id,
				insertedData.services.roomService.service_id
			);
			expect(detail).toBeUndefined();
			expect(
				await lastRenewedText(
					insertedData.activePatientServices.johnRoomService
						.active_service_id
				)
			).toBeNull();
		});

		it("renews a due hourly service by whole elapsed hours", async () => {
			await arrangeRenewal();
			await query(
				"UPDATE ActivePatientService SET is_active = false WHERE patient_id = $1 AND service_id = $2",
				[
					insertedData.patients.johnPatient.patient_id,
					insertedData.services.roomService.service_id
				]
			);
			const cron = new PatientAutoRenewalCron(
				() => new Date("2026-01-03T12:30:00+02:00")
			);

			await cron.processServiceRenewals();

			const detail = await latestServiceDetail(
				insertedData.bills.johnsBill.bill_id,
				insertedData.services.monitoring.service_id
			);
			expect(detail).toBeDefined();
			// Jan1 08:00 -> Jan3 12:30 Cairo = 52.5h -> 52 whole hours.
			expect(detail!.quantity).toBe(52);
			expect(
				await lastRenewedText(
					insertedData.activePatientServices.johnMonitoringService
						.active_service_id
				)
			).toContain("2026-01-03 12:00:00");
		});
	}
);
