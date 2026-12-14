import EmployeeModel, { EmployeeListOptions } from "../../models/Employee.model.js";
import { CreateEmployeeDTO } from "../../utils/types/employees.js";
import { query } from "../../models/database/connection.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";

// DB-backed suite (formerly a pool-spy mock). The xdescribe guard from
// the mock era is retained: outside NODE_ENV=test the suite is disabled
// (skipped) rather than failing — see Slice 1 C5 note in counts-ledger.
(process.env.NODE_ENV === "test" ? describe : xdescribe)("EmployeeModel", () => {
	let insertedData: TestData;

	beforeEach(async () => {
		await dbHelper.clearDatabase();
		insertedData = await dbHelper.seedDatabase();
	});

	describe("getAllEmployees", () => {
		it("should return all seeded employees with a stable total", async () => {
			const { rows, total } = await EmployeeModel.getAllEmployees();

			expect(total).toBe(5);
			expect(rows.length).toBe(5);
			expect(rows.map((e) => e.employee_id)).toContain(
				insertedData.employees.johnSmith.employee_id
			);
			expect(rows.map((e) => e.employee_id)).toContain(
				insertedData.employees.janeDoe.employee_id
			);
		});

		it("should filter by type, search, active flag and shift type", async () => {
			const { rows, total } = await EmployeeModel.getAllEmployees({
				type: "nurse",
				search: "Mary",
				isActive: true,
				shiftType: "morning"
			});

			expect(total).toBe(1);
			expect(rows.length).toBe(1);
			expect(rows[0].employee_id).toBe(
				insertedData.employees.maryBrown.employee_id
			);
		});

		it("should sort and paginate with a stable total", async () => {
			const { rows, total } = await EmployeeModel.getAllEmployees({
				type: "nurse",
				sort: "hireDate",
				dir: "desc",
				offset: 0,
				limit: 1
			});

			// Mary Brown (hired 6 months ago) sorts before James Wilson
			// (1 year ago); total still counts the whole filtered set.
			expect(total).toBe(2);
			expect(rows.length).toBe(1);
			expect(rows[0].employee_id).toBe(
				insertedData.employees.maryBrown.employee_id
			);
		});

		it("should fall back to the default sort for unknown and prototype sort keys", async () => {
			const bogus = await EmployeeModel.getAllEmployees({
				sort: "bogus" as EmployeeListOptions["sort"]
			});
			expect(bogus.total).toBe(5);
			expect(bogus.rows[0].name).toBe("Admin Jane Doe");

			const proto = await EmployeeModel.getAllEmployees({
				sort: "toString" as EmployeeListOptions["sort"]
			});
			expect(proto.total).toBe(5);
			expect(proto.rows[0].name).toBe("Admin Jane Doe");
		});
	});

	describe("getEmployeeById", () => {
		it("should return a seeded employee by id and null for unknown ids", async () => {
			const employee = await EmployeeModel.getEmployeeById(
				insertedData.employees.maryBrown.employee_id
			);

			expect(employee).not.toBeNull();
			expect(employee!.name).toBe("Nurse Mary Brown");
			expect(employee!.employee_type).toBe("nurse");

			expect(await EmployeeModel.getEmployeeById(999999)).toBeNull();
		});
	});

	describe("createEmployee", () => {
		it("should create an employee and persist shift times as HH:mm:ss strings", async () => {
			const dto: CreateEmployeeDTO = {
				name: "Temp Nurse",
				is_facility_employee: true,
				hire_date: "2023-01-01",
				employee_type: "nurse",
				need_clock_in: true,
				shift_start_time: "08:00:00",
				shift_end_time: "16:00:00"
			};

			const created = await EmployeeModel.createEmployee(dto);
			expect(created.employee_id).toBeGreaterThan(0);
			expect(created.name).toBe("Temp Nurse");

			const persisted = await EmployeeModel.getEmployeeById(
				created.employee_id
			);
			expect(persisted!.shift_start_time).toBe("08:00:00");
			expect(persisted!.shift_end_time).toBe("16:00:00");
		});
	});

	describe("updateEmployee", () => {
		it("should update name and normalize a shift time to HH:mm:ss", async () => {
			const employeeId = insertedData.employees.maryBrown.employee_id;

			const updated = await EmployeeModel.updateEmployee(employeeId, {
				name: "Updated Name",
				shift_start_time: "09:30"
			});

			expect(updated!.name).toBe("Updated Name");
			expect(updated!.shift_start_time).toBe("09:30:00");

			const persisted = await EmployeeModel.getEmployeeById(employeeId);
			expect(persisted!.shift_start_time).toBe("09:30:00");
		});

		it("should ignore non-allowlisted keys in updateEmployee", async () => {
			const employeeId = insertedData.employees.maryBrown.employee_id;
			// Only `name` is allowlisted here; the crafted key, the PK
			// override attempt, and the unknown column must never reach SQL.
			const dto = {
				name: "Updated Name",
				employee_id: 999,
				"name = $1, is_active = false --": "pwned",
				unknown_column: "x"
			} as unknown as Partial<CreateEmployeeDTO>;

			const updated = await EmployeeModel.updateEmployee(employeeId, dto);

			expect(updated!.employee_id).toBe(employeeId);
			expect(updated!.name).toBe("Updated Name");
			// Crafted is_active assignment was ignored, not executed.
			expect(updated!.is_active).toBeTrue();
		});

		it("should throw when updateEmployee receives only non-allowlisted keys", async () => {
			const employeeId = insertedData.employees.maryBrown.employee_id;
			const dto = {
				employee_id: 999,
				"name = $1, is_active = false --": "pwned"
			} as unknown as Partial<CreateEmployeeDTO>;

			await expectAsync(
				EmployeeModel.updateEmployee(employeeId, dto)
			).toBeRejectedWithError("No fields to update");

			const unchanged = await EmployeeModel.getEmployeeById(employeeId);
			expect(unchanged!.name).toBe("Nurse Mary Brown");
		});
	});

	describe("deleteEmployee", () => {
		it("should delete a freshly created employee", async () => {
			const created = await EmployeeModel.createEmployee({
				name: "Disposable Employee",
				is_facility_employee: true,
				hire_date: "2023-01-01",
				employee_type: "other",
				need_clock_in: false,
				shift_start_time: "08:00:00",
				shift_end_time: "16:00:00"
			});

			await EmployeeModel.deleteEmployee(created.employee_id);

			expect(
				await EmployeeModel.getEmployeeById(created.employee_id)
			).toBeNull();
		});

		it("should reject deleting a doctor-linked employee and keep the row", async () => {
			const doctorEmployeeId =
				insertedData.employees.johnSmith.employee_id;

			// Doctor.doctor_id references Employee without cascade, so the
			// delete must fail with an FK violation and the row survives.
			await expectAsync(
				EmployeeModel.deleteEmployee(doctorEmployeeId)
			).toBeRejectedWithError(/foreign key/);

			const stillThere =
				await EmployeeModel.getEmployeeById(doctorEmployeeId);
			expect(stillThere).not.toBeNull();
			expect(stillThere!.name).toBe("Dr. John Smith");
		});

		it("should delete a nurse and cascade its payment and clock-in rows", async () => {
			const nurse = insertedData.employees.maryBrown;
			const paymentsBefore = await query(
				"SELECT COUNT(*)::int AS count FROM EmployeePayment WHERE employee_id = $1",
				[nurse.employee_id]
			);
			expect(paymentsBefore.rows[0].count).toBeGreaterThan(0);

			await EmployeeModel.deleteEmployee(nurse.employee_id);

			expect(
				await EmployeeModel.getEmployeeById(nurse.employee_id)
			).toBeNull();
			const paymentsAfter = await query(
				"SELECT COUNT(*)::int AS count FROM EmployeePayment WHERE employee_id = $1",
				[nurse.employee_id]
			);
			expect(paymentsAfter.rows[0].count).toBe(0);
			const clockInsAfter = await query(
				"SELECT COUNT(*)::int AS count FROM EmployeeClockIn WHERE employee_id = $1",
				[nurse.employee_id]
			);
			expect(clockInsAfter.rows[0].count).toBe(0);
		});
	});

	describe("searchEmployeesByName", () => {
		it("should find employees by partial name and return empty when none match", async () => {
			// "%John%" also matches "Dr. Sarah Johnson".
			const found = await EmployeeModel.searchEmployeesByName("John");
			expect(found.length).toBe(2);
			expect(found.map((e) => e.employee_id)).toContain(
				insertedData.employees.johnSmith.employee_id
			);
			expect(found.map((e) => e.employee_id)).toContain(
				insertedData.employees.sarahJohnson.employee_id
			);

			const none = await EmployeeModel.searchEmployeesByName("ZzzNoMatch");
			expect(none).toEqual([]);
		});
	});

	describe("getAvailableNurses", () => {
		it("should return the seeded facility nurses", async () => {
			const nurses = await EmployeeModel.getAvailableNurses();

			const ids = nurses
				.map((n) => n.employee_id)
				.sort((a: number, b: number) => a - b);
			const expected = [
				insertedData.employees.maryBrown.employee_id,
				insertedData.employees.jamesWilson.employee_id
			].sort((a: number, b: number) => a - b);
			expect(ids).toEqual(expected);
		});
	});
});
