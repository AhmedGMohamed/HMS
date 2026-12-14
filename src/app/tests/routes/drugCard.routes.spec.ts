import jwt from "jsonwebtoken";
import request from "supertest";
import { createApp } from "../../app.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";

// Route-level permission matrix for drugCard.routes (Slice 7 P2-C1):
// reads need only verifyToken (router.use); writes need manage_pharmacy.
(process.env.NODE_ENV === "test" ? describe : xdescribe)(
	"DrugCard routes permission matrix",
	() => {
		const app = createApp();
		let data: TestData;
		let limitedToken: string;
		let pharmacyToken: string;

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

		const validBody = {
			name: "Route Probe Drug",
			manufacturer: "ProbeCo",
			provider: "MediSupply",
			is_obligatory_continuous: true,
			sale_quantity: 100,
			frequency: "12 hours",
			min_stock_alert: 50,
			max_days_expiry_alert: 90,
			unit_conversion: { larger: "box", smaller: "tablet", ratio: 100 }
		};

		beforeAll(async () => {
			await dbHelper.clearDatabase();
			data = await dbHelper.seedDatabase();
			limitedToken = sign(
				data.users.limited.user_id,
				"limited",
				"Limited User",
				[]
			);
			pharmacyToken = sign(data.users.user.user_id, "user", "User", [
				"manage_pharmacy"
			]);
		});

		it("allows any authenticated user on read routes", async () => {
			const list = await request(app)
				.get("/api/pharmacy/drugs/cards")
				.set("Authorization", `Bearer ${limitedToken}`);
			expect(list.status).toBe(200);
			expect(list.body.data.length).toBe(3);

			const byId = await request(app)
				.get(
					`/api/pharmacy/drugs/cards/${data.drugCards.paracetamol.drug_id}`
				)
				.set("Authorization", `Bearer ${limitedToken}`);
			expect(byId.status).toBe(200);
			expect(byId.body.name).toBe("Paracetamol");

			const search = await request(app)
				.get("/api/pharmacy/drugs/cards/search/drugs?q=Para")
				.set("Authorization", `Bearer ${limitedToken}`);
			expect(search.status).toBe(200);

			const lowStock = await request(app)
				.get("/api/pharmacy/drugs/cards/monitor/low-stock")
				.set("Authorization", `Bearer ${limitedToken}`);
			expect(lowStock.status).toBe(200);
		});

		it("denies write routes without manage_pharmacy (403)", async () => {
			const created = await request(app)
				.post("/api/pharmacy/drugs/cards")
				.set("Authorization", `Bearer ${limitedToken}`)
				.send(validBody);
			expect(created.status).toBe(403);

			const updated = await request(app)
				.put(
					`/api/pharmacy/drugs/cards/${data.drugCards.paracetamol.drug_id}`
				)
				.set("Authorization", `Bearer ${limitedToken}`)
				.send({ name: "Renamed" });
			expect(updated.status).toBe(403);

			const deleted = await request(app)
				.delete(
					`/api/pharmacy/drugs/cards/${data.drugCards.paracetamol.drug_id}`
				)
				.set("Authorization", `Bearer ${limitedToken}`);
			expect(deleted.status).toBe(403);
		});

		it("allows manage_pharmacy writes end to end (create 201, update 200, delete 204)", async () => {
			const headers = { Authorization: `Bearer ${pharmacyToken}` };

			const created = await request(app)
				.post("/api/pharmacy/drugs/cards")
				.set(headers)
				.send(validBody);
			expect(created.status).toBe(201);
			const drugId = created.body.drug_id as number;
			expect(drugId).toBeGreaterThan(0);

			const updated = await request(app)
				.put(`/api/pharmacy/drugs/cards/${drugId}`)
				.set(headers)
				.send({ name: "Renamed Route Drug" });
			expect(updated.status).toBe(200);
			expect(updated.body.name).toBe("Renamed Route Drug");

			const deleted = await request(app)
				.delete(`/api/pharmacy/drugs/cards/${drugId}`)
				.set(headers);
			expect(deleted.status).toBe(204);
		});

		it("returns 401 without a token and for an invalid token", async () => {
			const anonymous = await request(app).get("/api/pharmacy/drugs/cards");
			expect(anonymous.status).toBe(401);

			const invalid = await request(app)
				.get("/api/pharmacy/drugs/cards")
				.set("Authorization", "Bearer not-a-real-token");
			expect(invalid.status).toBe(401);
		});
	}
);
