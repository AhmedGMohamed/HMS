import jwt from "jsonwebtoken";
import request from "supertest";
import { createApp } from "../../app.js";
import DoctorModel from "../../models/Doctor.model.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";

(process.env.NODE_ENV === "test" ? describe : xdescribe)(
	"Doctors routes e2e",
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
			adminToken = sign(data.users.admin.user_id, "admin", "Admin", []);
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
		const limited = (req: request.Test) => as(limitedToken)(req);

		const doctorBody = (overrides: Record<string, unknown> = {}) => ({
			name: "Dr. Route Probe",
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

		it("lists doctors in the envelope and returns one by id", async () => {
			const list = await limited(request(app).get("/api/doctors"));
			expect(list.status).toBe(200);
			expect(list.body.total).toBe(2);

			const found = await admin(
				request(app).get(
					`/api/doctors/${data.doctors.johnSmith.doctor_id}`
				)
			);
			expect(found.status).toBe(200);
			expect(found.body.doctor_type).toBe("attending");

			const unknown = await admin(request(app).get("/api/doctors/999999"));
			expect(unknown.status).toBe(404);
		});

		it("creates a doctor as admin (201) and denies non-admins (403)", async () => {
			const denied = await limited(
				request(app).post("/api/doctors").send(doctorBody())
			);
			expect(denied.status).toBe(403);

			const created = await admin(
				request(app).post("/api/doctors").send(doctorBody())
			);
			expect(created.status).toBe(201);
			expect(created.body.name).toBe("Dr. Route Probe");
		});

		it("updates and deletes a doctor as admin", async () => {
			const created = await DoctorModel.createDoctor(
				doctorBody({ name: "Dr. Delete Probe" }) as never
			);
			const doctorId = created.employee_id;

			const updated = await admin(
				request(app)
					.put(`/api/doctors/${doctorId}`)
					.send({ name: "Dr. Renamed Probe" })
			);
			expect(updated.status).toBe(200);
			expect(updated.body.name).toBe("Dr. Renamed Probe");

			const deleted = await admin(
				request(app).delete(`/api/doctors/${doctorId}`)
			);
			expect(deleted.status).toBe(204);
		});

		it("returns doctor service-price overrides for a doctor", async () => {
			const doctorId = data.doctors.johnSmith.doctor_id;
			await DoctorModel.setDoctorServicePrice(
				doctorId,
				data.services.roomService.service_id,
				250.5
			);

			const res = await limited(
				request(app).get(`/api/doctors/${doctorId}/services/prices`)
			);
			expect(res.status).toBe(200);
			expect(res.body.length).toBe(1);
			expect(Number(res.body[0].price)).toBe(250.5);
			expect(res.body[0].service_name).toBe("Room Service");
		});

		it("currently 400s doctor search (route shadowed by /:id — adjudication)", async () => {
			// GET /doctors/:id is registered before GET /doctors/search, so
			// "search" is captured as an id and validateId rejects it.
			const res = await admin(
				request(app).get("/api/doctors/search?q=Sarah")
			);
			expect(res.status).toBe(400);
			expect(res.body).toEqual({ error: "Invalid ID parameter" });
		});
	}
);
