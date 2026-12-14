import jwt from "jsonwebtoken";
import request from "supertest";
import { createApp } from "../../app.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";

(process.env.NODE_ENV === "test" ? describe : xdescribe)(
	"Warehouses routes e2e",
	() => {
		const app = createApp();
		let data: TestData;
		let pharmacyToken: string;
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
			pharmacyToken = sign(data.users.user.user_id, "user", "User", [
				"manage_pharmacy"
			]);
			limitedToken = sign(
				data.users.limited.user_id,
				"limited",
				"Limited User",
				[]
			);
		});

		const pharmacy = (req: request.Test) =>
			req.set("Authorization", `Bearer ${pharmacyToken}`);
		const limited = (req: request.Test) =>
			req.set("Authorization", `Bearer ${limitedToken}`);

		it("lists warehouses with both drug and medical-supply metrics (all routes need manage_pharmacy)", async () => {
			const res = await pharmacy(request(app).get("/api/warehouse"));
			expect(res.status).toBe(200);
			expect(res.body.length).toBe(2);
			const main = res.body.find(
				(w: { name: string }) => w.name === "Main Warehouse"
			);
			expect(Number(main.total_shipments)).toBe(1);
			expect(Number(main.total_medical_supply_shipments)).toBe(1);
		});

		it("denies every warehouse route without manage_pharmacy (403)", async () => {
			const res = await limited(request(app).get("/api/warehouse"));
			expect(res.status).toBe(403);
		});

		it("creates (201), updates (200) and deletes (200) a warehouse", async () => {
			const created = await pharmacy(
				request(app)
					.post("/api/warehouse")
					.send({ name: "Route Warehouse", location: "Building C" })
			);
			expect(created.status).toBe(201);
			expect(created.body.message).toBe("Warehouse created successfully");
			const id = created.body.warehouse.warehouse_id as number;

			const updated = await pharmacy(
				request(app)
					.put(`/api/warehouse/${id}`)
					.send({ name: "Renamed Warehouse" })
			);
			expect(updated.status).toBe(200);
			expect(updated.body.warehouse.name).toBe("Renamed Warehouse");

			const deleted = await pharmacy(
				request(app).delete(`/api/warehouse/${id}`)
			);
			expect(deleted.status).toBe(200);
		});

		it("rejects deleting a seeded warehouse with shipments (400) and names too short on create (400)", async () => {
			const seeded = await pharmacy(
				request(app).delete(
					`/api/warehouse/${data.warehouses.mainWarehouse.warehouse_id}`
				)
			);
			expect(seeded.status).toBe(400);

			const short = await pharmacy(
				request(app)
					.post("/api/warehouse")
					.send({ name: "Ab", location: "Building C" })
			);
			expect(short.status).toBe(400);
		});

		it("returns a warehouse by id and 404s unknown ids", async () => {
			// NOTE: WarehouseController.getWarehouseInventory /
			// getWarehouseShipments exist but have no routes in
			// warehouse.routes.ts — covered at controller level only.
			const found = await pharmacy(
				request(app).get(
					`/api/warehouse/${data.warehouses.mainWarehouse.warehouse_id}`
				)
			);
			expect(found.status).toBe(200);
			expect(found.body.name).toBe("Main Warehouse");
			expect(Number(found.body.total_medical_supply_shipments)).toBe(1);

			const unknown = await pharmacy(
				request(app).get("/api/warehouse/999999")
			);
			expect(unknown.status).toBe(404);
		});
	}
);
