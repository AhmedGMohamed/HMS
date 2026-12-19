import jwt from "jsonwebtoken";
import request from "supertest";
import { createApp } from "../../app.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";

(process.env.NODE_ENV === "test" ? describe : xdescribe)(
	"Patients routes e2e",
	() => {
		const app = createApp();
		let data: TestData;
		let adminToken: string;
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
			adminToken = sign(
				data.users.admin.user_id,
				"admin",
				"Admin",
				[]
			);
			limitedToken = sign(
				data.users.limited.user_id,
				"limited",
				"Limited User",
				[]
			);
		});

		const admin = (req: request.Test) =>
			req.set("Authorization", `Bearer ${adminToken}`);
		const limited = (req: request.Test) =>
			req.set("Authorization", `Bearer ${limitedToken}`);

		it("lists patients in the paginated envelope (200)", async () => {
			const res = await admin(request(app).get("/api/patients"));
			expect(res.status).toBe(200);
			expect(res.body.total).toBe(3);
			expect(res.body.data.length).toBe(3);
		});

		it("returns a patient by id (200) and 400 for unknown ids", async () => {
			const found = await admin(
				request(app).get(
					`/api/patients/${data.patients.johnPatient.patient_id}`
				)
			);
			expect(found.status).toBe(200);
			expect(found.body.name).toBe("John Patient");

			const unknown = await admin(request(app).get("/api/patients/999999"));
			expect(unknown.status).toBe(400);
			expect(unknown.body).toEqual({ error: "Patient not found" });
		});

		it("denies the list to a limited user (403) and anonymous calls (401)", async () => {
			const denied = await limited(request(app).get("/api/patients"));
			expect(denied.status).toBe(403);

			const anonymous = await request(app).get("/api/patients");
			expect(anonymous.status).toBe(401);
		});

		it("creates a patient (201) and validates required fields (400)", async () => {
			const created = await admin(
				request(app)
					.post("/api/patients")
					.send({
						name: "Route Created Patient",
						gender: "female",
						payment_type: "cash"
					})
			);
			expect(created.status).toBe(201);
			expect(created.body.name).toBe("Route Created Patient");

			const invalid = await admin(
				request(app).post("/api/patients").send({ name: "Incomplete" })
			);
			expect(invalid.status).toBe(400);
		});

		it("admits then discharges a patient over HTTP with a linked final bill", async () => {
			const bobId = data.patients.bobJohnson.patient_id;
			const admitted = await admin(
				request(app)
					.post(`/api/patients/${bobId}/admit`)
					.send({
						diagnosis: "E2E admission",
						attending_doctors: [data.doctors.johnSmith.doctor_id],
						attending_nurses: [data.employees.maryBrown.employee_id]
					})
			);
			expect(admitted.status).toBe(201);
			const billId = admitted.body.admission.bill_id as number;
			expect(billId).toBeGreaterThan(0);
			expect(admitted.body.bill.bill_id).toBe(billId);

			const discharged = await admin(
				request(app)
					.post(`/api/patients/${bobId}/discharge`)
					.send({ leave_reason: "improvement" })
			);
			expect(discharged.status).toBe(200);
			expect(discharged.body.patient.is_active).toBeFalse();
			expect(discharged.body.finalBill.bill_id).toBe(billId);

			// The discharged admission's history still scopes its staff.
			const history = await admin(
				request(app).get(`/api/patients/${bobId}/history`)
			);
			expect(history.status).toBe(200);
			const episode = history.body.find(
				(row: { bill_id?: number }) => row.bill_id === billId
			);
			expect(episode).toBeDefined();
			expect(episode.attending_doctor_ids).toContain(
				data.doctors.johnSmith.doctor_id
			);
			expect(episode.attending_nurse_ids).toContain(
				data.employees.maryBrown.employee_id
			);

			// Wire contract: the renderer camelizes this key generically and
			// consumers read `attendingNurseIds`, so the snake_case key on
			// the wire must stay singular `attending_nurse_ids`.
			expect(Object.keys(episode)).toContain("attending_nurse_ids");
			expect(history.text).toContain('"attending_nurse_ids"');
		});

		it("rejects admitting an already-admitted patient (400)", async () => {
			const res = await admin(
				request(app)
					.post(
						`/api/patients/${data.patients.johnPatient.patient_id}/admit`
					)
					.send({
						diagnosis: "again",
						attending_doctors: [data.doctors.johnSmith.doctor_id],
						attending_nurses: [data.employees.maryBrown.employee_id]
					})
			);
			expect(res.status).toBe(400);
			expect(res.body.error).toBe("Patient is already admitted");
		});
	}
);
