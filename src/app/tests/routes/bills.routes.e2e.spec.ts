import jwt from "jsonwebtoken";
import request from "supertest";
import { createApp } from "../../app.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";

(process.env.NODE_ENV === "test" ? describe : xdescribe)(
	"Bills routes e2e",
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

		const admin = (req: request.Test) =>
			req.set("Authorization", `Bearer ${adminToken}`);
		const limited = (req: request.Test) =>
			req.set("Authorization", `Bearer ${limitedToken}`);

		it("returns a bill with joined details (200)", async () => {
			const res = await admin(
				request(app).get(`/api/bills/${data.bills.johnsBill.bill_id}`)
			);
			expect(res.status).toBe(200);
			expect(res.body.bill_id).toBe(data.bills.johnsBill.bill_id);
			expect(Number(res.body.total_amount)).toBe(1500);
			expect(Array.isArray(res.body.bill_details)).toBeTrue();
			expect(res.body.bill_details.length).toBe(2);
		});

		it("returns 404 for an unknown bill", async () => {
			const res = await admin(request(app).get("/api/bills/999999"));
			expect(res.status).toBe(404);
			expect(res.body).toEqual({ error: "Bill not found" });
		});

		it("updates allowlisted fields and returns the recalculated bill", async () => {
			const res = await admin(
				request(app)
					.put(`/api/bills/${data.bills.johnsBill.bill_id}`)
					.send({ discount: 42, paid_amount: 1200 })
			);
			expect(res.status).toBe(200);
			expect(Number(res.body.discount)).toBe(42);
			expect(Number(res.body.paid_amount)).toBe(1200);
		});

		it("denies a limited user (403) and anonymous calls (401)", async () => {
			const denied = await limited(
				request(app).get(`/api/bills/${data.bills.johnsBill.bill_id}`)
			);
			expect(denied.status).toBe(403);

			const anonymous = await request(app).get(
				`/api/bills/${data.bills.johnsBill.bill_id}`
			);
			expect(anonymous.status).toBe(401);
		});
	}
);
