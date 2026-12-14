import jwt from "jsonwebtoken";
import request from "supertest";
import { createApp } from "../../app.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";

(process.env.NODE_ENV === "test" ? describe : xdescribe)(
	"Employees routes e2e",
	() => {
		const app = createApp();
		let data: TestData;
		let adminToken: string;
		let employeesToken: string;
		let limitedToken: string;

		const sign = (
			userId: number,
			username: string,
			role: string,
			permissions: string[]
		) =>
			jwt.sign(
				{ userId, username, role, permissions },
				process.env.JWT_SECRET || "your-secret-key"
			);

		beforeEach(async () => {
			await dbHelper.clearDatabase();
			data = await dbHelper.seedDatabase();
			adminToken = sign(data.users.admin.user_id, "admin", "Admin", []);
			employeesToken = sign(data.users.user.user_id, "user", "User", [
				"manage_employees"
			]);
			limitedToken = sign(
				data.users.limited.user_id,
				"limited",
				"Limited User",
				[]
			);
		});

		const as = (token: string) => (req: request.Test) =>
			req.set("Authorization", `Bearer ${token}`);
		const admin = (req: request.Test) => as(adminToken)(req);
		const employeesMgr = (req: request.Test) => as(employeesToken)(req);
		const limited = (req: request.Test) => as(limitedToken)(req);

		it("lists employees in the envelope for manage_employees users", async () => {
			const res = await employeesMgr(request(app).get("/api/employees"));
			expect(res.status).toBe(200);
			expect(res.body.total).toBe(5);
			expect(res.body.data.length).toBe(5);
		});

		it("denies the list without manage_employees (403)", async () => {
			const res = await limited(request(app).get("/api/employees"));
			expect(res.status).toBe(403);
		});

		it("returns available nurses to any authenticated user", async () => {
			const res = await limited(
				request(app).get("/api/employees/nurses/available")
			);
			expect(res.status).toBe(200);
			expect(res.body.length).toBe(2);
		});

		it("returns an employee by id and 404s unknown ids", async () => {
			const found = await employeesMgr(
				request(app).get(
					`/api/employees/${data.employees.maryBrown.employee_id}`
				)
			);
			expect(found.status).toBe(200);
			expect(found.body.name).toBe("Nurse Mary Brown");

			const unknown = await employeesMgr(
				request(app).get("/api/employees/999999")
			);
			expect(unknown.status).toBe(404);
		});

		it("creates an employee as admin (201) and denies non-admins (403)", async () => {
			const body = {
				name: "Route Nurse",
				is_facility_employee: true,
				hire_date: "2023-01-01",
				employee_type: "nurse",
				need_clock_in: true,
				shift_start_time: "08:00:00",
				shift_end_time: "16:00:00"
			};
			const denied = await employeesMgr(
				request(app).post("/api/employees").send(body)
			);
			expect(denied.status).toBe(403);

			const created = await admin(
				request(app).post("/api/employees").send(body)
			);
			expect(created.status).toBe(201);
			expect(created.body.name).toBe("Route Nurse");
		});

		it("updates an employee as admin and deletes a fresh one (204)", async () => {
			const created = await admin(
				request(app)
					.post("/api/employees")
					.send({
						name: "Disposable Route Employee",
						is_facility_employee: true,
						hire_date: "2023-01-01",
						employee_type: "other",
						need_clock_in: false,
						shift_start_time: "08:00:00",
						shift_end_time: "16:00:00"
					})
			);
			const id = created.body.employee_id as number;

			const updated = await admin(
				request(app)
					.put(`/api/employees/${id}`)
					.send({ name: "Renamed Route Employee" })
			);
			expect(updated.status).toBe(200);
			expect(updated.body.name).toBe("Renamed Route Employee");

			const deleted = await admin(
				request(app).delete(`/api/employees/${id}`)
			);
			expect(deleted.status).toBe(204);
		});

		it("currently 400s employee search (route shadowed by /:id — adjudication)", async () => {
			// GET /:id is registered before GET /search, so "search" is
			// captured as an id and validateId rejects it. Recorded as an
			// adjudication candidate; asserted as current behaviour.
			const res = await employeesMgr(
				request(app).get("/api/employees/search?q=Mary")
			);
			expect(res.status).toBe(400);
			expect(res.body).toEqual({ error: "Invalid ID parameter" });
		});
	}
);
