import type { Request, Response } from "express";
import EmployeeController from "../../controllers/Employee.controller.js";
import EmployeeModel from "../../models/Employee.model.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";

interface MockResponse {
	status: jasmine.Spy;
	json: jasmine.Spy;
	send: jasmine.Spy;
}

function makeResponse(): MockResponse {
	const json = jasmine.createSpy("json");
	const send = jasmine.createSpy("send");
	const status = jasmine
		.createSpy("status")
		.and.callFake(() => ({ json, send }));
	return { status, json, send };
}

function asResponse(response: MockResponse): Response {
	return response as unknown as Response;
}

function makeRequest(args: {
	params?: Record<string, string>;
	query?: Record<string, unknown>;
	body?: Record<string, unknown>;
}): Request {
	return {
		params: args.params ?? {},
		query: args.query ?? {},
		body: args.body ?? {}
	} as unknown as Request;
}

function lastPayload(res: MockResponse): Record<string, unknown> {
	return res.json.calls.mostRecent().args[0] as Record<string, unknown>;
}

(process.env.NODE_ENV === "test" ? describe : xdescribe)(
	"EmployeeController",
	() => {
		let insertedData: TestData;

		beforeEach(async () => {
			await dbHelper.clearDatabase();
			insertedData = await dbHelper.seedDatabase();
		});

		describe("getAllEmployees", () => {
			it("returns the paginated envelope over seeded employees", async () => {
				const res = makeResponse();
				await EmployeeController.getAllEmployees(
					makeRequest({ query: {} }),
					asResponse(res)
				);

				expect(res.status).toHaveBeenCalledWith(200);
				const payload = lastPayload(res) as {
					data: unknown[];
					total: number;
				};
				expect(payload.total).toBe(5);
				expect(payload.data.length).toBe(5);
			});

			it("filters by type and returns all with all=true", async () => {
				const nurses = makeResponse();
				await EmployeeController.getAllEmployees(
					makeRequest({ query: { type: "nurse" } }),
					asResponse(nurses)
				);
				expect((lastPayload(nurses) as { total: number }).total).toBe(2);

				const all = makeResponse();
				await EmployeeController.getAllEmployees(
					makeRequest({ query: { all: "true" } }),
					asResponse(all)
				);
				expect(
					(lastPayload(all) as { data: unknown[] }).data.length
				).toBe(5);
			});
		});

		describe("getEmployeeById", () => {
			it("returns an employee (200) and 404s unknown ids", async () => {
				const found = makeResponse();
				await EmployeeController.getEmployeeById(
					makeRequest({
						params: {
							id: String(insertedData.employees.maryBrown.employee_id)
						}
					}),
					asResponse(found)
				);
				expect(found.status).toHaveBeenCalledWith(200);
				expect(lastPayload(found).name).toBe("Nurse Mary Brown");

				const unknown = makeResponse();
				await EmployeeController.getEmployeeById(
					makeRequest({ params: { id: "999999" } }),
					asResponse(unknown)
				);
				expect(unknown.status).toHaveBeenCalledWith(404);
				expect(lastPayload(unknown)).toEqual({
					error: "Employee not found"
				});
			});
		});

		describe("createEmployee", () => {
			it("creates an employee (201) persisting shift times as strings", async () => {
				const res = makeResponse();
				await EmployeeController.createEmployee(
					makeRequest({
						body: {
							name: "Controller Nurse",
							is_facility_employee: true,
							hire_date: "2023-01-01",
							employee_type: "nurse",
							need_clock_in: true,
							shift_start_time: "08:00:00",
							shift_end_time: "16:00:00"
						}
					}),
					asResponse(res)
				);

				expect(res.status).toHaveBeenCalledWith(201);
				const payload = lastPayload(res);
				expect(payload.name).toBe("Controller Nurse");
				const persisted = await EmployeeModel.getEmployeeById(
					payload.employee_id as number
				);
				expect(persisted!.shift_start_time).toBe("08:00:00");
			});
		});

		describe("updateEmployee", () => {
			it("updates fields (200) with shift-time normalization", async () => {
				const employeeId = insertedData.employees.maryBrown.employee_id;
				const res = makeResponse();
				await EmployeeController.updateEmployee(
					makeRequest({
						params: { id: String(employeeId) },
						body: { name: "Updated Name", shift_start_time: "09:30" }
					}),
					asResponse(res)
				);

				expect(res.status).toHaveBeenCalledWith(200);
				const payload = lastPayload(res);
				expect(payload.name).toBe("Updated Name");
				expect(payload.shift_start_time).toBe("09:30:00");
			});

			it("returns 404 for an unknown employee", async () => {
				const res = makeResponse();
				await EmployeeController.updateEmployee(
					makeRequest({
						params: { id: "999999" },
						body: { name: "Ghost" }
					}),
					asResponse(res)
				);
				expect(res.status).toHaveBeenCalledWith(404);
			});
		});

		describe("deleteEmployee", () => {
			it("deletes a freshly created employee (204)", async () => {
				const created = await EmployeeModel.createEmployee({
					name: "Disposable Employee",
					is_facility_employee: true,
					hire_date: "2023-01-01",
					employee_type: "other",
					need_clock_in: false,
					shift_start_time: "08:00:00",
					shift_end_time: "16:00:00"
				});
				const res = makeResponse();
				await EmployeeController.deleteEmployee(
					makeRequest({ params: { id: String(created.employee_id) } }),
					asResponse(res)
				);

				expect(res.status).toHaveBeenCalledWith(204);
				expect(res.send).toHaveBeenCalled();
				expect(
					await EmployeeModel.getEmployeeById(created.employee_id)
				).toBeNull();
			});

			it("returns 500 for a doctor-linked employee (FK violation, unmapped)", async () => {
				const res = makeResponse();
				await EmployeeController.deleteEmployee(
					makeRequest({
						params: {
							id: String(insertedData.employees.johnSmith.employee_id)
						}
					}),
					asResponse(res)
				);

				expect(res.status).toHaveBeenCalledWith(500);
				expect(lastPayload(res)).toEqual({
					error: "Failed to delete employee"
				});
				expect(
					await EmployeeModel.getEmployeeById(
						insertedData.employees.johnSmith.employee_id
					)
				).not.toBeNull();
			});
		});

		describe("searchEmployeesByName", () => {
			it("finds employees by partial name via the q param", async () => {
				const res = makeResponse();
				await EmployeeController.searchEmployeesByName(
					makeRequest({ query: { q: "Mary" } }),
					asResponse(res)
				);

				expect(res.status).toHaveBeenCalledWith(200);
				const payload = lastPayload(res) as unknown as Array<
					Record<string, unknown>
				>;
				expect(payload.length).toBe(1);
				expect(payload[0].name).toBe("Nurse Mary Brown");
			});
		});

		describe("getAvailableNurses", () => {
			it("returns the seeded facility nurses", async () => {
				const res = makeResponse();
				await EmployeeController.getAvailableNurses(
					makeRequest({}),
					asResponse(res)
				);

				expect(res.status).toHaveBeenCalledWith(200);
				const payload = lastPayload(res) as unknown as Array<
					Record<string, unknown>
				>;
				expect(payload.length).toBe(2);
				expect(payload.map((n) => n.employee_id).sort()).toEqual(
					[
						insertedData.employees.maryBrown.employee_id,
						insertedData.employees.jamesWilson.employee_id
					].sort()
				);
			});
		});
	}
);
