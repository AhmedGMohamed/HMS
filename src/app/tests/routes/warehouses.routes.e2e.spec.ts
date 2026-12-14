import jwt from "jsonwebtoken";
import request from "supertest";
import { createApp } from "../../app.js";
import AuditLogModel from "../../models/AuditLog.model.js";
import { query } from "../../models/database/connection.js";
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

		it("separates drug inventory from medical-supply inventory (no cross-contamination)", async () => {
			const warehouseId = data.warehouses.mainWarehouse.warehouse_id;

			const drugs = await pharmacy(
				request(app).get(`/api/warehouse/${warehouseId}/inventory/drugs`)
			);
			expect(drugs.status).toBe(200);
			expect(drugs.body.length).toBe(1);
			expect(drugs.body[0].drug_name).toBe("Paracetamol");
			expect(drugs.body[0].supply_id).toBeUndefined();
			expect(drugs.body[0].expiry_status).toBe("ok");

			const supplies = await pharmacy(
				request(app).get(
					`/api/warehouse/${warehouseId}/inventory/medical-supplies`
				)
			);
			expect(supplies.status).toBe(200);
			expect(supplies.body.length).toBe(1);
			expect(supplies.body[0].supply_name).toBe(
				"Disposable Syringe 5ml"
			);
			expect(supplies.body[0].drug_id).toBeUndefined();
			expect(supplies.body[0].expiry_status).toBe("ok");
		});

		it("separates drug shipments from medical-supply shipments", async () => {
			const warehouseId = data.warehouses.mainWarehouse.warehouse_id;

			const drugShipments = await pharmacy(
				request(app).get(`/api/warehouse/${warehouseId}/shipments/drugs`)
			);
			expect(drugShipments.status).toBe(200);
			expect(drugShipments.body.length).toBe(1);
			expect(drugShipments.body[0].drug_name).toBe("Paracetamol");
			expect(drugShipments.body[0].supply_name).toBeUndefined();
			expect(drugShipments.body[0].created_by_username).toBe("admin");

			const supplyShipments = await pharmacy(
				request(app).get(
					`/api/warehouse/${warehouseId}/shipments/medical-supplies`
				)
			);
			expect(supplyShipments.status).toBe(200);
			expect(supplyShipments.body.length).toBe(1);
			expect(supplyShipments.body[0].supply_name).toBe(
				"Disposable Syringe 5ml"
			);
			expect(supplyShipments.body[0].drug_name).toBeUndefined();
			expect(supplyShipments.body[0].created_by_username).toBe("admin");
		});

		it("classifies medical-supply expiry as expired/warning/ok", async () => {
			const insertSupplyShipment = async (offsetDays: number) => {
				const { rows } = await query(
					`INSERT INTO MedicalSupplyShipment (
						supply_id, warehouse_id, buy_quantity, quantity, buy_price, expiry_date, created_by_user_id
					) VALUES ($1, $2, 3, 3, 1.00, CURRENT_DATE + $3::int, $4)
					RETURNING shipment_id`,
					[
						data.medicalSupplies.disposableSyringe.supply_id,
						data.warehouses.mainWarehouse.warehouse_id,
						offsetDays,
						data.users.admin.user_id
					]
				);
				return rows[0].shipment_id as number;
			};
			const warningId = await insertSupplyShipment(10);
			const expiredId = await insertSupplyShipment(-1);

			const res = await pharmacy(
				request(app).get(
					`/api/warehouse/${data.warehouses.mainWarehouse.warehouse_id}/inventory/medical-supplies`
				)
			);
			expect(res.status).toBe(200);
			const byId = new Map<number, { expiry_status: string }>(
				res.body.map(
					(r: { shipment_id: number; expiry_status: string }) => [
						r.shipment_id,
						r
					]
				)
			);
			expect(
				byId.get(
					data.medicalSupplyShipments.syringeMainWarehouse.shipment_id
				).expiry_status
			).toBe("ok");
			expect(byId.get(warningId).expiry_status).toBe("warning");
			expect(byId.get(expiredId).expiry_status).toBe("expired");
		});

		it("returns 401 unauthenticated and 403 without manage_pharmacy on the new routes", async () => {
			const anonymous = await request(app).get(
				`/api/warehouse/${data.warehouses.mainWarehouse.warehouse_id}/inventory/drugs`
			);
			expect(anonymous.status).toBe(401);

			const denied = await limited(
				request(app).get(
					`/api/warehouse/${data.warehouses.mainWarehouse.warehouse_id}/inventory/medical-supplies`
				)
			);
			expect(denied.status).toBe(403);
		});

		it("writes audit rows for the four separated inventory/shipments routes", async () => {
			const warehouseId = data.warehouses.mainWarehouse.warehouse_id;
			const urls = [
				`/api/warehouse/${warehouseId}/inventory/drugs`,
				`/api/warehouse/${warehouseId}/inventory/medical-supplies`,
				`/api/warehouse/${warehouseId}/shipments/drugs`,
				`/api/warehouse/${warehouseId}/shipments/medical-supplies`
			];
			for (const url of urls) {
				const res = await pharmacy(request(app).get(url));
				expect(res.status).toBe(200);
			}

			const rows = await AuditLogModel.getAllAuditLogs();
			const theirs = rows.filter((r) =>
				urls.includes(r.details.url as string)
			);
			expect(theirs.length).toBe(4);
			expect(theirs.every((r) => r.action_type === "View")).toBeTrue();
			expect(theirs.every((r) => r.username === "user")).toBeTrue();
		});
	}
);
