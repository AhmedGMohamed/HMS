import DoctorModel from "../../models/Doctor.model.js";
import type { CreateDoctorDTO } from "../../utils/types/employees.d.js";
import { query } from "../../models/database/connection.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";

/**
 * Doctor list pagination / filtering / sorting.
 *
 * `seedDatabase()` inserts exactly two doctors: "Dr. John Smith"
 * (attending, daily 500, per-patient 100, active) and
 * "Dr. Sarah Johnson" (referring, referral bonus 50, no daily /
 * per-patient pay, active).
 */
describe("DoctorModel", () => {
	let insertedData: TestData;

	beforeAll(() => {
		expect(process.env.NODE_ENV).toBe("test");
	});

	beforeEach(async () => {
		await dbHelper.clearDatabase();
		insertedData = await dbHelper.seedDatabase();
	});

	describe("getAllDoctors", () => {
		it("should return a page plus the full total", async () => {
			const { rows, total } = await DoctorModel.getAllDoctors();

			expect(total).toBe(2);
			expect(rows.length).toBe(2);
			expect(rows.some((d) => d.name === "Dr. John Smith")).toBeTrue();
			// The Doctor columns are joined onto the Employee payload.
			const attending = rows.find((d) => d.name === "Dr. John Smith")!;
			expect(attending.doctor_type).toBe("attending");
			expect(attending.payment_calculation).toBe("both");
		});

		it("should return an empty page when no doctors exist", async () => {
			await dbHelper.clearDatabase();

			const { rows, total } = await DoctorModel.getAllDoctors();
			expect(total).toBe(0);
			expect(rows.length).toBe(0);
		});

		it("should paginate with a stable total", async () => {
			const first = await DoctorModel.getAllDoctors({
				offset: 0,
				limit: 1
			});
			expect(first.total).toBe(2);
			expect(first.rows.length).toBe(1);

			const second = await DoctorModel.getAllDoctors({
				offset: 1,
				limit: 1
			});
			expect(second.total).toBe(2);
			expect(second.rows.length).toBe(1);
			expect(second.rows[0].employee_id).not.toBe(
				first.rows[0].employee_id
			);
		});

		it("should filter by search, doctor type, and shift", async () => {
			const byName = await DoctorModel.getAllDoctors({ search: "Sarah" });
			expect(byName.total).toBe(1);
			expect(byName.rows[0].name).toBe("Dr. Sarah Johnson");

			const referring = await DoctorModel.getAllDoctors({
				doctorType: "referring"
			});
			expect(referring.total).toBe(1);
			expect(referring.rows[0].name).toBe("Dr. Sarah Johnson");

			// Seeded doctors carry no shift; give one a shift so the
			// filter has something to match.
			await query(
				"UPDATE Employee SET shift_type = 'morning' WHERE employee_id = $1",
				[insertedData.employees.johnSmith.employee_id]
			);
			const byShift = await DoctorModel.getAllDoctors({
				shiftType: "morning"
			});
			expect(byShift.total).toBe(1);
			expect(byShift.rows[0].name).toBe("Dr. John Smith");
		});

		it("should filter by active flag on the doctor row", async () => {
			const active = await DoctorModel.getAllDoctors({ isActive: true });
			expect(active.total).toBe(2);

			const inactive = await DoctorModel.getAllDoctors({
				isActive: false
			});
			expect(inactive.total).toBe(0);
			expect(inactive.rows.length).toBe(0);
		});

		it("should sort by daily pay ascending with NULLS LAST", async () => {
			const { rows } = await DoctorModel.getAllDoctors({
				sort: "dailyPay",
				dir: "asc"
			});

			expect(Number(rows[0].daily_pay)).toBe(500);
			expect(rows[rows.length - 1].daily_pay).toBeNull();
		});

		it("should sort by name descending", async () => {
			const { rows } = await DoctorModel.getAllDoctors({
				sort: "name",
				dir: "desc"
			});

			expect(rows[0].name).toBe("Dr. Sarah Johnson");
			expect(rows[rows.length - 1].name).toBe("Dr. John Smith");
		});
	});

	const idleInTransactionCount = async (): Promise<number> => {
		const result = await query(
			`SELECT COUNT(*)::int AS count FROM pg_stat_activity
			 WHERE usename = current_user AND state = 'idle in transaction'`
		);
		return result.rows[0].count as number;
	};

	const doctorDto = (
		name: string,
		overrides: Partial<CreateDoctorDTO> = {}
	): CreateDoctorDTO => ({
		name,
		is_facility_employee: false,
		hire_date: "2024-01-01",
		employee_type: "doctor",
		need_clock_in: false,
		shift_start_time: "08:00:00",
		shift_end_time: "16:00:00",
		doctor_type: "attending",
		is_active: true,
		...overrides
	});

	describe("createDoctor", () => {
		it("should roll back the employee insert when the doctor insert fails", async () => {
			await expectAsync(
				DoctorModel.createDoctor(
					doctorDto("Dr. Tx Rollback", {
						daily_pay: "not-a-number" as unknown as number
					})
				)
			).toBeRejectedWithError(/invalid input syntax/);

			const count = await query(
				"SELECT COUNT(*)::int AS count FROM Employee WHERE name = $1",
				["Dr. Tx Rollback"]
			);
			expect(count.rows[0].count).toBe(0);
			expect(await idleInTransactionCount()).toBe(0);
		});
	});

	describe("updateDoctor", () => {
		it("should roll back the employee update when the doctor update fails", async () => {
			const doctorId = insertedData.doctors.johnSmith.doctor_id;
			await expectAsync(
				DoctorModel.updateDoctor(doctorId, {
					name: "Dr. Renamed Should Not Persist",
					daily_pay: "not-a-number" as unknown as number
				})
			).toBeRejectedWithError(/invalid input syntax/);

			const doctor = await DoctorModel.getDoctorById(doctorId);
			expect(doctor!.name).toBe("Dr. John Smith");
			expect(await idleInTransactionCount()).toBe(0);
		});

		it("should apply a valid rename across both tables", async () => {
			const doctorId = insertedData.doctors.johnSmith.doctor_id;
			const updated = await DoctorModel.updateDoctor(doctorId, {
				name: "Dr. John Renamed"
			});
			expect(updated!.name).toBe("Dr. John Renamed");
			const doctor = await DoctorModel.getDoctorById(doctorId);
			expect(doctor!.name).toBe("Dr. John Renamed");
		});
	});

	describe("searchDoctorsByName", () => {
		it("should find doctors by partial name with doctor fields joined", async () => {
			const sarah = await DoctorModel.searchDoctorsByName("Sarah");
			expect(sarah.length).toBe(1);
			expect(sarah[0].name).toBe("Dr. Sarah Johnson");
			expect(sarah[0].doctor_type).toBe("referring");
			expect(Number(sarah[0].referral_bonus)).toBe(50);

			const smith = await DoctorModel.searchDoctorsByName("Smith");
			expect(smith.length).toBe(1);
			expect(smith[0].name).toBe("Dr. John Smith");
			expect(smith[0].doctor_type).toBe("attending");
			expect(Number(smith[0].daily_pay)).toBe(500);
		});

		it("should return an empty array when no doctor matches", async () => {
			expect(await DoctorModel.searchDoctorsByName("Nobody")).toEqual([]);
		});
	});

	describe("deleteDoctor", () => {
		it("should delete a freshly created doctor from both tables", async () => {
			const created = await DoctorModel.createDoctor(
				doctorDto("Dr. Delete Me", { doctor_type: "referring" })
			);
			// TIME columns round-trip as 'HH:mm:ss' strings.
			expect(created.shift_start_time).toBe("08:00:00");
			expect(created.shift_end_time).toBe("16:00:00");
			const idRow = await query(
				"SELECT doctor_id FROM Doctor WHERE doctor_id = $1",
				[created.employee_id]
			);
			const doctorId = idRow.rows[0].doctor_id as number;
			await DoctorModel.deleteDoctor(doctorId);
			expect(await DoctorModel.getDoctorById(doctorId)).toBeNull();
		});

		it("should resolve for an unknown doctor without leaking a transaction", async () => {
			await DoctorModel.deleteDoctor(999999);
			expect(await idleInTransactionCount()).toBe(0);
		});
	});
});
