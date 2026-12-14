import jwt from "jsonwebtoken";
import request from "supertest";
import { createApp } from "../../app.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";

// E2E happy/403/404/validation paths for the pharmacy drug routers
// (shipments, transactions, usages) over HTTP.
(process.env.NODE_ENV === "test" ? describe : xdescribe)(
	"Drug routes e2e",
	() => {
		const app = createApp();
		let data: TestData;
		let adminToken: string;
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
			adminToken = sign(data.users.admin.user_id, "admin", "Admin", []);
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

		const as = (token: string) => (req: request.Test) =>
			req.set("Authorization", `Bearer ${token}`);
		// Call-time wrappers: tokens are assigned in beforeEach, after
		// these consts are defined.
		const admin = (req: request.Test) => as(adminToken)(req);
		const pharmacy = (req: request.Test) => as(pharmacyToken)(req);
		const limited = (req: request.Test) => as(limitedToken)(req);

		describe("drug shipments", () => {
			const shipmentBody = () => ({
				drug_id: data.drugCards.paracetamol.drug_id,
				warehouse_id: data.warehouses.mainWarehouse.warehouse_id,
				quantity: 5,
				buy_price: 100,
				expiry_date: "2030-12-31",
				prices: [
					{
						pricelist_id: data.priceLists.standard.pricelist_id,
						price: 100,
						requires_prepayment: true,
						prepayment_type: "fixed",
						prepayment_amount: 10
					}
				]
			});

			it("lists shipments and creates then deletes one (201/204)", async () => {
				const list = await admin(
					request(app).get("/api/pharmacy/drugs/shipments")
				);
				expect(list.status).toBe(200);
				expect(list.body.length).toBe(3);

				const created = await pharmacy(
					request(app)
						.post("/api/pharmacy/drugs/shipments")
						.send(shipmentBody())
				);
				expect(created.status).toBe(201);
				const shipmentId = created.body.shipment_id as number;
				expect(shipmentId).toBeGreaterThan(0);

				const deleted = await pharmacy(
					request(app).delete(
						`/api/pharmacy/drugs/shipments/${shipmentId}`
					)
				);
				expect(deleted.status).toBe(204);
			});

			it("denies creation without manage_pharmacy (403)", async () => {
				const res = await limited(
					request(app)
						.post("/api/pharmacy/drugs/shipments")
						.send(shipmentBody())
				);
				expect(res.status).toBe(403);
			});

			it("returns 404 for an unknown shipment", async () => {
				const res = await admin(
					request(app).get("/api/pharmacy/drugs/shipments/999999")
				);
				expect(res.status).toBe(404);
			});
		});

		describe("drug transactions", () => {
			it("creates an outside transaction (201) and lists/summarises", async () => {
				const created = await pharmacy(
					request(app)
						.post("/api/pharmacy/drugs/transactions")
						.send({
							shipment_id:
								data.drugShipments.insulinEmergencyWarehouse.shipment_id,
							transaction_type: "outside",
							quantity: 1,
							price: 50
						})
				);
				expect(created.status).toBe(201);
				expect(created.body.shipment_id).toBe(
					data.drugShipments.insulinEmergencyWarehouse.shipment_id
				);

				const list = await admin(
					request(app).get("/api/pharmacy/drugs/transactions")
				);
				expect(list.status).toBe(200);

				const summary = await admin(
					request(app).get("/api/pharmacy/drugs/transactions/reports/summary")
				);
				expect(summary.status).toBe(200);
				expect(summary.body).toBeDefined();
			});

			it("validates transaction creation inputs (400)", async () => {
				const res = await pharmacy(
					request(app)
						.post("/api/pharmacy/drugs/transactions")
						.send({ shipment_id: 1 })
				);
				expect(res.status).toBe(400);
			});
		});

		describe("drug usages", () => {
			it("creates a usage (201) and lists available shipments", async () => {
				const created = await pharmacy(
					request(app)
						.post("/api/pharmacy/drugs/usages")
						.send({
							patient_id: data.patients.johnPatient.patient_id,
							drug_id: data.drugCards.paracetamol.drug_id,
							shipment_id:
								data.drugShipments.paracetamolMainWarehouse.shipment_id,
							quantity: 1,
							price: 100
						})
				);
				expect(created.status).toBe(201);
				expect(created.body.patient_id).toBe(
					data.patients.johnPatient.patient_id
				);

				const available = await admin(
					request(app).get(
						`/api/pharmacy/drugs/usages/shipments/${data.drugCards.paracetamol.drug_id}`
					)
				);
				expect(available.status).toBe(200);
				expect(Array.isArray(available.body)).toBeTrue();
				expect(available.body.length).toBeGreaterThan(0);
			});

			it("lists usages and rejects invalid creation quantities (400)", async () => {
				const list = await admin(
					request(app).get("/api/pharmacy/drugs/usages")
				);
				expect(list.status).toBe(200);
				expect(list.body.length).toBeGreaterThan(0);

				const invalid = await pharmacy(
					request(app)
						.post("/api/pharmacy/drugs/usages")
						.send({
							patient_id: data.patients.johnPatient.patient_id,
							drug_id: data.drugCards.paracetamol.drug_id,
							shipment_id:
								data.drugShipments.paracetamolMainWarehouse.shipment_id,
							quantity: -1,
							price: 100
						})
				);
				expect(invalid.status).toBe(400);
			});

			it("returns 401 for unauthenticated usage creation (no permission gate on this router)", async () => {
				const res = await request(app)
					.post("/api/pharmacy/drugs/usages")
					.send({
						patient_id: data.patients.johnPatient.patient_id,
						drug_id: data.drugCards.paracetamol.drug_id,
						shipment_id:
							data.drugShipments.paracetamolMainWarehouse.shipment_id,
						quantity: 1,
						price: 100
					});
				expect(res.status).toBe(401);
			});
		});
	}
);
