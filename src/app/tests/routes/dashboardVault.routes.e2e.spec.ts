import jwt from "jsonwebtoken";
import request from "supertest";
import { createApp } from "../../app.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";

(process.env.NODE_ENV === "test" ? describe : xdescribe)(
	"Dashboard + Vault routes e2e",
	() => {
		const app = createApp();
		let data: TestData;
		let dashboardToken: string;
		let vaultToken: string;
		let manageVaultToken: string;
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
			const plain = data.users.user;
			dashboardToken = sign(plain.user_id, "user", "User", [
				"view_dashboard"
			]);
			vaultToken = sign(plain.user_id, "user", "User", ["view_vault"]);
			manageVaultToken = sign(plain.user_id, "user", "User", [
				"view_vault",
				"manage_vault"
			]);
			limitedToken = sign(
				data.users.limited.user_id,
				"limited",
				"Limited User",
				[]
			);
		});

		it("dashboard admin-statistics requires view_dashboard (403 limited, 200 dashboard user)", async () => {
			const denied = await request(app)
				.get("/api/dashboard/admin-statistics")
				.set("Authorization", `Bearer ${limitedToken}`);
			expect(denied.status).toBe(403);

			const ok = await request(app)
				.get("/api/dashboard/admin-statistics")
				.set("Authorization", `Bearer ${dashboardToken}`);
			expect(ok.status).toBe(200);
			expect(ok.body.activePatientsCount).toBe(1);
			expect(ok.body.todayRevenue).toBe(3800);
			expect(ok.body.lowStockItemsCount).toBe(2);
			expect(ok.body.nearExpiryItemsCount).toBe(1);
		});

		it("dashboard user-statistics and chart-data work for any authenticated user", async () => {
			const userStats = await request(app)
				.get("/api/dashboard/user-statistics")
				.set("Authorization", `Bearer ${limitedToken}`);
			expect(userStats.status).toBe(200);
			expect(userStats.body.lowStockItemsCount).toBe(2);

			const chart = await request(app)
				.get("/api/dashboard/chart-data")
				.set("Authorization", `Bearer ${limitedToken}`);
			expect(chart.status).toBe(200);
			expect(chart.body.length).toBe(30);
			expect(chart.body[chart.body.length - 1].revenue).toBe(3800);
		});

		it("vault summary requires view_vault and returns seeded totals (200/403)", async () => {
			const denied = await request(app)
				.get("/api/vault/summary?start_date=2024-01-01&end_date=2030-12-31")
				.set("Authorization", `Bearer ${dashboardToken}`);
			expect(denied.status).toBe(403);

			const ok = await request(app)
				.get("/api/vault/summary?start_date=2024-01-01&end_date=2030-12-31")
				.set("Authorization", `Bearer ${vaultToken}`);
			expect(ok.status).toBe(200);
			expect(ok.body.patient_payments_total).toBe(1800);
			expect(ok.body.net_profit).toBeCloseTo(-9486.15, 2);
		});

		it("vault report lists return seeded rows and 400 on missing dates", async () => {
			const headers = { Authorization: `Bearer ${vaultToken}` };
			const range = "?start_date=2024-01-01&end_date=2030-12-31";

			const services = await request(app)
				.get(`/api/vault/patient-services${range}`)
				.set(headers);
			expect(services.status).toBe(200);
			expect(services.body.length).toBe(2);

			const wages = await request(app)
				.get(`/api/vault/wages-owed${range}`)
				.set(headers);
			expect(wages.status).toBe(200);
			expect(wages.body.length).toBe(2);

			const missing = await request(app)
				.get("/api/vault/summary")
				.set(headers);
			expect(missing.status).toBe(400);
		});

		it("vault manual payments: create needs manage_vault (201), list reflects it", async () => {
			const denied = await request(app)
				.post("/api/vault/manual-payments")
				.set("Authorization", `Bearer ${vaultToken}`)
				.send({ payment_amount: 500, payment_type: "addition" });
			expect(denied.status).toBe(403);

			const created = await request(app)
				.post("/api/vault/manual-payments")
				.set("Authorization", `Bearer ${manageVaultToken}`)
				.send({
					payment_amount: 500,
					payment_type: "addition",
					description: "route probe"
				});
			expect(created.status).toBe(201);

			const list = await request(app)
				.get("/api/vault/manual-payments?start_date=2024-01-01&end_date=2030-12-31")
				.set("Authorization", `Bearer ${vaultToken}`);
			expect(list.status).toBe(200);
			expect(list.body.length).toBe(1);
			expect(list.body[0].description).toBe("route probe");
		});

		it("returns 401 unauthenticated on dashboard and vault routes", async () => {
			const dashboard = await request(app).get(
				"/api/dashboard/admin-statistics"
			);
			expect(dashboard.status).toBe(401);
			const vault = await request(app).get(
				"/api/vault/summary?start_date=2024-01-01&end_date=2030-12-31"
			);
			expect(vault.status).toBe(401);
		});
	}
);
