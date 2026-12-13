import EmployeeModel, { EmployeeListOptions } from "../../models/Employee.model.js";
import pool from "../../models/database/connection.js";
import { Employee, CreateEmployeeDTO } from "../../utils/types/employees.js";

// Mock-pool suite: no-op outside the test env (xdescribe = skipped).
// A pending() call in beforeAll surfaces as a suite ERROR in Jasmine,
// so the describe itself is disabled instead.
(process.env.NODE_ENV === "test" ? describe : xdescribe)("EmployeeModel", () => {
	let mockPoolQuery: jasmine.Spy;

	beforeEach(() => {
		mockPoolQuery = spyOn(pool, "query").and.callFake(() => {
			return Promise.resolve({ rows: [] } as any)
		});
	});

	afterEach(() => {
		mockPoolQuery.calls.reset();
	});

	it("should get all employees", async () => {
		const mockEmployees: Employee[] = [
			{
				employee_id: 1,
				name: "John Doe",
				is_facility_employee: true,
				hire_date: "2023-01-01",
				employee_type: "nurse",
				need_clock_in: true
			}
		];
		mockPoolQuery.and.callFake((sql: string) =>
			Promise.resolve({
				rows: sql.includes("COUNT(*)")
					? [{ total: mockEmployees.length }]
					: mockEmployees
			} as any)
		);

		const { rows, total } = await EmployeeModel.getAllEmployees();
		expect(rows).toEqual(mockEmployees);
		expect(total).toBe(1);
		expect(mockPoolQuery).toHaveBeenCalledTimes(2);
	});

	it("should pass filters, sort, and pagination to the query", async () => {
		mockPoolQuery.and.callFake((sql: string) =>
			Promise.resolve({
				rows: sql.includes("COUNT(*)") ? [{ total: 0 }] : []
			} as any)
		);

		await EmployeeModel.getAllEmployees({
			type: "nurse",
			search: "Mary",
			isActive: true,
			shiftType: "morning",
			sort: "hireDate",
			dir: "desc",
			offset: 25,
			limit: 25
		});

		const dataCall = mockPoolQuery.calls.allArgs()[0];
		const sql = dataCall[0] as string;
		expect(sql).toContain("employee_type = $1");
		expect(sql).toContain("name ILIKE $2");
		expect(sql).toContain("is_active = $3");
		expect(sql).toContain("shift_type = $4");
		expect(sql).toContain("ORDER BY hire_date DESC");
		expect(sql).toContain("LIMIT $5 OFFSET $6");
		expect(dataCall[1]).toEqual([
			"nurse",
			"%Mary%",
			true,
			"morning",
			25,
			25
		]);
	});

	it("should fall back to the default sort for unknown and prototype sort keys", async () => {
		mockPoolQuery.and.callFake((sql: string) =>
			Promise.resolve({
				rows: sql.includes("COUNT(*)") ? [{ total: 0 }] : []
			})
		);

		await EmployeeModel.getAllEmployees({
			sort: "bogus" as EmployeeListOptions["sort"]
		});
		let sql = mockPoolQuery.calls.argsFor(0)[0] as string;
		expect(sql).toContain("ORDER BY name ASC");
		expect(sql).not.toContain("undefined");

		mockPoolQuery.calls.reset();
		await EmployeeModel.getAllEmployees({
			sort: "toString" as EmployeeListOptions["sort"]
		});
		sql = mockPoolQuery.calls.argsFor(0)[0] as string;
		expect(sql).toContain("ORDER BY name ASC");
		expect(sql).not.toContain("toString");
		expect(sql).not.toContain("undefined");
	});

	it("should get employee by ID", async () => {
		const mockEmployee: Employee = {
			employee_id: 1,
			name: "John Doe",
			is_facility_employee: true,
			hire_date: "2023-01-01",
			employee_type: "nurse",
			need_clock_in: true
		};
		mockPoolQuery.and.returnValue(
			Promise.resolve({ rows: [mockEmployee] })
		);

		const employee = await EmployeeModel.getEmployeeById(1);
		expect(employee).toEqual(mockEmployee);
		expect(mockPoolQuery).toHaveBeenCalledWith(
			"SELECT * FROM Employee WHERE employee_id = $1",
			[1]
		);
	});

	it("should create an employee", async () => {
		const dto: CreateEmployeeDTO = {
			name: "Jane Doe",
			is_facility_employee: true,
			hire_date: "2023-01-01",
			employee_type: "nurse",
			need_clock_in: true,
			shift_start_time: "08:00:00",
			shift_end_time: "16:00:00"
		};
		const mockEmployee: Employee = { ...dto, employee_id: 2 };
		mockPoolQuery.and.returnValue(
			Promise.resolve({ rows: [mockEmployee] })
		);

		const employee = await EmployeeModel.createEmployee(dto);
		expect(employee).toEqual(mockEmployee);
		expect(mockPoolQuery).toHaveBeenCalledWith(jasmine.any(String), [
			dto.name,
			undefined,
			dto.is_facility_employee,
			dto.hire_date,
			true,
			dto.employee_type,
			undefined,
			0.0,
			undefined,
			undefined,
			undefined,
			dto.need_clock_in,
			undefined,
			dto.shift_start_time,
			dto.shift_end_time
		]);
	});

	it("should update an employee", async () => {
		const employee_id = 1;
		const dto: Partial<CreateEmployeeDTO> = {
			name: "Updated Name",
			shift_start_time: "09:30"
		};
		const mockEmployee: Employee = {
			employee_id,
			name: "Updated Name",
			is_facility_employee: true,
			hire_date: "2023-01-01",
			employee_type: "nurse",
			need_clock_in: true
		};
		mockPoolQuery.and.returnValue(
			Promise.resolve({ rows: [mockEmployee] })
		);

		const employee = await EmployeeModel.updateEmployee(employee_id, dto);
		expect(employee).toEqual(mockEmployee);
		expect(mockPoolQuery).toHaveBeenCalledWith(
			"UPDATE Employee SET name = $1, shift_start_time = $2 WHERE employee_id = $3 RETURNING *",
			[dto.name, "09:30:00", employee_id]
		);
	});

	it("should ignore non-allowlisted keys in updateEmployee", async () => {
		const employee_id = 1;
		// Only `name` is allowlisted here; the crafted key, the PK override
		// attempt, and the unknown column must never reach the SQL text.
		const dto = {
			name: "Updated Name",
			employee_id: 999,
			"name = $1, is_active = false --": "pwned",
			unknown_column: "x"
		} as unknown as Partial<CreateEmployeeDTO>;
		mockPoolQuery.and.returnValue(
			Promise.resolve({ rows: [{ employee_id, name: "Updated Name" }] })
		);

		await EmployeeModel.updateEmployee(employee_id, dto);

		expect(mockPoolQuery).toHaveBeenCalledWith(
			"UPDATE Employee SET name = $1 WHERE employee_id = $2 RETURNING *",
			["Updated Name", employee_id]
		);
		const sql = mockPoolQuery.calls.argsFor(0)[0] as string;
		expect(sql).not.toContain("is_active = false");
		expect(sql).not.toContain("unknown_column");
	});

	it("should throw when updateEmployee receives only non-allowlisted keys", async () => {
		const dto = {
			employee_id: 999,
			"name = $1, is_active = false --": "pwned"
		} as unknown as Partial<CreateEmployeeDTO>;

		let error: unknown;
		try {
			await EmployeeModel.updateEmployee(1, dto);
		} catch (e) {
			error = e;
		}
		expect(error).toBeInstanceOf(Error);
		expect((error as Error).message).toBe("No fields to update");
		expect(mockPoolQuery).not.toHaveBeenCalled();
	});

	it("should delete an employee", async () => {
		mockPoolQuery.and.returnValue(Promise.resolve({ rows: [] }));

		await EmployeeModel.deleteEmployee(1);
		expect(mockPoolQuery).toHaveBeenCalledWith(
			"DELETE FROM Employee WHERE employee_id = $1",
			[1]
		);
	});

	it("should search employees by name", async () => {
		const mockEmployees: Employee[] = [
			{
				employee_id: 1,
				name: "John Doe",
				is_facility_employee: true,
				hire_date: "2023-01-01",
				employee_type: "nurse",
				need_clock_in: true
			}
		];
		mockPoolQuery.and.returnValue(Promise.resolve({ rows: mockEmployees }));

		const employees = await EmployeeModel.searchEmployeesByName("John");
		expect(employees).toEqual(mockEmployees);
		expect(mockPoolQuery).toHaveBeenCalledWith(
			"SELECT * FROM Employee WHERE name ILIKE $1",
			["%John%"]
		);
	});
});
