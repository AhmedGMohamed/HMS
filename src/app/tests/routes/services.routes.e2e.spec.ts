import jwt from "jsonwebtoken";
import request from "supertest";
import { createApp } from "../../app.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";

(process.env.NODE_ENV === "test" ? describe : xdescribe)(
	"Services routes e2e",
	() => {
		const app = createApp();
		let data: TestData;
		let adminToken: string;
		let servicesToken: string;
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
			servicesToken = sign(data.users.user.user_id, "user", "User", [
				"manage_services"
			]);
			limitedToken = sign(
				data.users.limited.user_id,
				"limited",
				"Limited User",
				[]
			);
		});

		const admin = (req: request.Test) =>
			req.set("Authorization", `Bearer ${adminToken}`);
		const servicesMgr = (req: request.Test) =>
			req.set("Authorization", `Bearer ${servicesToken}`);
		const limited = (req: request.Test) =>
			req.set("Authorization", `Bearer ${limitedToken}`);

		it("lists services in the paginated envelope (200)", async () => {
			const res = await admin(request(app).get("/api/services"));
			expect(res.status).toBe(200);
			expect(res.body.total).toBe(4);
			expect(res.body.data.length).toBe(4);
		});

		it("returns a service with prices/drugs and 404s unknown ids", async () => {
			const found = await admin(
				request(app).get(
					`/api/services/${data.services.monitoring.service_id}`
				)
			);
			expect(found.status).toBe(200);
			expect(found.body.drugs.length).toBe(3);

			const unknown = await admin(request(app).get("/api/services/999999"));
			expect(unknown.status).toBe(404);
		});

		it("creates, partially updates (prices preserved) and deletes a service", async () => {
			const created = await servicesMgr(
				request(app)
					.post("/api/services")
					.send({
						name: "Route Probe Service",
						auto_renew: false,
						auto_add_on_admission: false,
						service_type: "once",
						prices: [
							{
								pricelist_id: data.priceLists.standard.pricelist_id,
								price: 123,
								requires_prepayment: false
							}
						]
					})
			);
			expect(created.status).toBe(201);
			const serviceId = created.body.service_id as number;

			const updated = await servicesMgr(
				request(app)
					.put(`/api/services/${serviceId}`)
					.send({ name: "Renamed Route Service" })
			);
			expect(updated.status).toBe(200);
			expect(updated.body.name).toBe("Renamed Route Service");
			expect(updated.body.prices.length).toBe(1);

			const deleted = await servicesMgr(
				request(app).delete(`/api/services/${serviceId}`)
			);
			expect(deleted.status).toBe(204);
		});

		it("partially updates a seeded service without touching its prices", async () => {
			const res = await servicesMgr(
				request(app)
					.put(`/api/services/${data.services.roomService.service_id}`)
					.send({ name: "Renamed Room" })
			);
			expect(res.status).toBe(200);
			expect(res.body.name).toBe("Renamed Room");
			expect(res.body.prices.length).toBe(3);
		});

		it("denies creation without manage_services (403)", async () => {
			const res = await limited(
				request(app)
					.post("/api/services")
					.send({
						name: "Denied Service",
						auto_renew: false,
						auto_add_on_admission: false,
						service_type: "once",
						prices: []
					})
			);
			expect(res.status).toBe(403);
		});
	}
);
