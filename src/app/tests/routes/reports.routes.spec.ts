import jwt from "jsonwebtoken";
import request from "supertest";
import { createApp } from "../../app.js";
import { query } from "../../models/database/connection.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";

// Route-level permission matrix for reports.routes (Slice 7 P2-C1):
// real JWTs against seeded users. verifyToken re-reads the DB role;
// permissions ride in the token (by design — see auth.middleware).
(process.env.NODE_ENV === "test" ? describe : xdescribe)(
	"Reports routes permission matrix",
	() => {
		const app = createApp();
		let data: TestData;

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

		let adminToken: string;
		let noPermToken: string;
		let viewReportsToken: string;
		let payrollToken: string;
		let reportsManagerToken: string;
		let payrollExportToken: string;

		const RANGE = "?start_date=2024-01-01&end_date=2030-12-31";

		let readRoutes: string[];
		let exportRoutes: string[];
		let payrollReadRoutes: string[];
		let payrollExportRoute: string;

		beforeAll(async () => {
			await dbHelper.clearDatabase();
			data = await dbHelper.seedDatabase();
			const john = data.patients.johnPatient.patient_id;
			const doctor = data.doctors.johnSmith.doctor_id;
			const nurse = data.employees.maryBrown.employee_id;
			const employee = data.employees.johnSmith.employee_id;
			const { rows } = await query(
				"SELECT payment_id FROM EmployeePayment WHERE employee_id = $1 ORDER BY payment_id LIMIT 1",
				[employee]
			);
			const paymentId = rows[0].payment_id;

			readRoutes = [
				"/api/reports/options",
				`/api/reports/patients/${john}${RANGE}`,
				`/api/reports/patients${RANGE}`,
				`/api/reports/doctors/${doctor}${RANGE}`,
				`/api/reports/doctors${RANGE}`,
				`/api/reports/nurses/${nurse}${RANGE}`,
				`/api/reports/nurses${RANGE}`,
				`/api/reports/statistics${RANGE}`,
				`/api/reports/clock-ins/${employee}${RANGE}`,
				`/api/reports/clock-ins${RANGE}`
			];
			exportRoutes = [
				`/api/reports/patients/export${RANGE}`,
				`/api/reports/doctors/export${RANGE}`,
				`/api/reports/nurses/export${RANGE}`,
				`/api/reports/statistics/export${RANGE}`,
				`/api/reports/clock-ins/export${RANGE}`
			];
			payrollReadRoutes = [
				`/api/reports/employee-payments/${employee}/payments/${paymentId}`,
				`/api/reports/employee-payments/${employee}${RANGE}`,
				`/api/reports/employee-payments${RANGE}`
			];
			payrollExportRoute = `/api/reports/employee-payments/export${RANGE}`;

			const admin = data.users.admin;
			const plain = data.users.user;
			const limited = data.users.limited;
			adminToken = sign(admin.user_id, "admin", "Admin", []);
			noPermToken = sign(limited.user_id, "limited", "Limited User", []);
			viewReportsToken = sign(plain.user_id, "user", "User", [
				"view_reports"
			]);
			payrollToken = sign(plain.user_id, "user", "User", [
				"view_reports",
				"manage_employees"
			]);
			reportsManagerToken = sign(plain.user_id, "user", "User", [
				"view_reports",
				"manage_reports"
			]);
			payrollExportToken = sign(plain.user_id, "user", "User", [
				"view_reports",
				"manage_employees",
				"manage_reports"
			]);
		});

		async function expectStatuses(
			token: string,
			routes: string[],
			expected: number
		) {
			const mismatches: string[] = [];
			for (const route of routes) {
				const res = await request(app)
					.get(route)
					.set("Authorization", `Bearer ${token}`);
				if (res.status !== expected) {
					mismatches.push(`${route}: expected ${expected}, got ${res.status}`);
				}
			}
			expect(mismatches).toEqual([]);
		}

		it("allows a view_reports user on every read route", async () => {
			await expectStatuses(viewReportsToken, readRoutes, 200);
		});

		it("denies a view_reports user on exports and payroll routes", async () => {
			await expectStatuses(viewReportsToken, exportRoutes, 403);
			await expectStatuses(viewReportsToken, payrollReadRoutes, 403);
			await expectStatuses(viewReportsToken, [payrollExportRoute], 403);
		});

		it("allows a payroll user on read + payroll-read routes, denies exports", async () => {
			await expectStatuses(payrollToken, readRoutes, 200);
			await expectStatuses(payrollToken, payrollReadRoutes, 200);
			await expectStatuses(payrollToken, exportRoutes, 403);
			await expectStatuses(payrollToken, [payrollExportRoute], 403);
		});

		it("allows a reports manager on exports, denies payroll routes", async () => {
			await expectStatuses(reportsManagerToken, exportRoutes, 200);
			await expectStatuses(reportsManagerToken, payrollReadRoutes, 403);
			await expectStatuses(reportsManagerToken, [payrollExportRoute], 403);
		});

		it("allows the full payroll-export permission set on the payroll export", async () => {
			await expectStatuses(payrollExportToken, [payrollExportRoute], 200);
		});

		it("denies a no-permission user on every reports route", async () => {
			await expectStatuses(
				noPermToken,
				[
					...readRoutes,
					...exportRoutes,
					...payrollReadRoutes,
					payrollExportRoute
				],
				403
			);
		});

		it("allows Admin (bypass) on every reports route", async () => {
			await expectStatuses(
				adminToken,
				[
					...readRoutes,
					...exportRoutes,
					...payrollReadRoutes,
					payrollExportRoute
				],
				200
			);
		});

		it("returns 401 without a token and for an invalid token", async () => {
			const anonymous = await request(app).get("/api/reports/options");
			expect(anonymous.status).toBe(401);
			expect(anonymous.body).toEqual({ error: "No token provided" });

			const invalid = await request(app)
				.get("/api/reports/options")
				.set("Authorization", "Bearer not-a-real-token");
			expect(invalid.status).toBe(401);
			expect(invalid.body).toEqual({ error: "Invalid token" });
		});
	}
);
