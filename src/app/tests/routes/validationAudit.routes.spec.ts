import jwt from "jsonwebtoken";
import request from "supertest";
import { createApp } from "../../app.js";
import AuditLogModel from "../../models/AuditLog.model.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";

// Route-level validation-middleware 400s and auditLogger wiring
// (Slice 7 P2-C2), exercised through the real createApp() stack.
(process.env.NODE_ENV === "test" ? describe : xdescribe)(
	"Route validation + audit wiring",
	() => {
		const app = createApp();
		let data: TestData;
		let adminToken: string;

		beforeEach(async () => {
			await dbHelper.clearDatabase();
			data = await dbHelper.seedDatabase();
			adminToken = jwt.sign(
				{
					userId: data.users.admin.user_id,
					username: "admin",
					role: "Admin",
					permissions: []
				},
				process.env.JWT_SECRET || "your-secret-key"
			);
		});

		const auth = (req: request.Test) =>
			req.set("Authorization", `Bearer ${adminToken}`);

		describe("validateId", () => {
			it("400s a non-numeric patient id", async () => {
				const res = await auth(request(app).get("/api/patients/abc"));
				expect(res.status).toBe(400);
				expect(res.body).toEqual({ error: "Invalid ID parameter" });
			});

			it("passes a numeric patient id through to the handler", async () => {
				const res = await auth(
					request(app).get(
						`/api/patients/${data.patients.johnPatient.patient_id}`
					)
				);
				expect(res.status).toBe(200);
				expect(res.body.name).toBe("John Patient");
			});
		});

		describe("validateHistoryId", () => {
			it("400s zero and non-numeric history ids", async () => {
				const patientId = data.patients.johnPatient.patient_id;
				for (const historyId of ["0", "abc"]) {
					const res = await auth(
						request(app).get(
							`/api/patients/${patientId}/admissions/${historyId}/details`
						)
					);
					expect(res.status).toBe(400);
					expect(res.body).toEqual({
						error: "Valid history ID is required"
					});
				}
			});

			it("passes a real history id through", async () => {
				const res = await auth(
					request(app).get(
						`/api/patients/${data.patients.johnPatient.patient_id}/admissions/${data.patientHistories.johnPatient.patient_history_id}/details`
					)
				);
				expect(res.status).toBe(200);
			});
		});

		describe("validateSearchTerm / validatePrefix", () => {
			it("400s patient search without q and passes with q", async () => {
				const missing = await auth(request(app).get("/api/patients/search"));
				expect(missing.status).toBe(400);
				expect(missing.body).toEqual({
					error: "Search term is required"
				});

				const found = await auth(
					request(app).get("/api/patients/search?q=John")
				);
				expect(found.status).toBe(200);
			});

			it("400s patient suggestions without prefix and passes with one", async () => {
				const missing = await auth(
					request(app).get("/api/patients/suggestions")
				);
				expect(missing.status).toBe(400);
				expect(missing.body).toEqual({ error: "Prefix is required" });

				const found = await auth(
					request(app).get("/api/patients/suggestions?prefix=Jo")
				);
				expect(found.status).toBe(200);
			});

			it("400s service search without q (validateSearchTerm on service routes)", async () => {
				const missing = await auth(request(app).get("/api/services/search"));
				expect(missing.status).toBe(400);
				expect(missing.body).toEqual({
					error: "Search term is required"
				});
			});
		});

		describe("auditLogger wiring", () => {
			it("writes a real AuditLog row for an authenticated GET", async () => {
				const res = await auth(request(app).get("/api/patients"));
				expect(res.status).toBe(200);

				const rows = await AuditLogModel.getAllAuditLogs();
				expect(rows.length).toBe(1);
				expect(rows[0].username).toBe("admin");
				expect(rows[0].action_type).toBe("View");
				expect(rows[0].details.description).toBe("View all patients");
				expect(rows[0].details.url).toBe("/api/patients");
			});

			it("resolves descriptions for query-string requests (Q6 fix at route level)", async () => {
				const res = await auth(
					request(app).get("/api/patients/search?q=John")
				);
				expect(res.status).toBe(200);

				const rows = await AuditLogModel.getAllAuditLogs();
				expect(rows.length).toBe(1);
				expect(rows[0].details.description).toBe("Search patients");
				expect(rows[0].details.query).toEqual({ q: "John" });
				expect(rows[0].details.url).toBe("/api/patients/search?q=John");
			});

			it("writes a Create row for an authenticated POST", async () => {
				const res = await auth(
					request(app)
						.post("/api/patients")
						.send({
							name: "Audit Probe Patient",
							gender: "male",
							payment_type: "cash"
						})
				);
				expect(res.status).toBe(201);

				const rows = await AuditLogModel.getAllAuditLogs();
				expect(rows.length).toBe(1);
				expect(rows[0].action_type).toBe("Create");
				expect(rows[0].details.description).toBe("Create patient");
			});

			it("does not write an audit row for unauthenticated requests (401 before auditLogger)", async () => {
				const res = await request(app).get("/api/patients");
				expect(res.status).toBe(401);
				expect(await AuditLogModel.getAllAuditLogs()).toEqual([]);
			});
		});
	}
);
