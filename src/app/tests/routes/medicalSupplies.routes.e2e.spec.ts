import jwt from "jsonwebtoken";
import request from "supertest";
import { createApp } from "../../app.js";
import PatientModel from "../../models/Patient.model.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";

(process.env.NODE_ENV === "test" ? describe : xdescribe)(
	"Medical supplies routes e2e",
	() => {
		const app = createApp();
		let data: TestData;
		let adminToken: string;
		let suppliesToken: string;
		let patientsToken: string;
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
			const plain = data.users.user;
			suppliesToken = sign(plain.user_id, "user", "User", [
				"manage_supplies"
			]);
			patientsToken = sign(plain.user_id, "user", "User", [
				"manage_patients"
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
		const admin = (req: request.Test) => as(adminToken)(req);
		const suppliesMgr = (req: request.Test) => as(suppliesToken)(req);
		const patientsMgr = (req: request.Test) => as(patientsToken)(req);
		const limited = (req: request.Test) => as(limitedToken)(req);

		describe("medical supplies", () => {
			it("lists supplies in the envelope and returns one by id", async () => {
				const list = await admin(
					request(app).get("/api/pharmacy/medical-supplies")
				);
				expect(list.status).toBe(200);
				expect(list.body.total).toBe(2);

				const found = await admin(
					request(app).get(
						`/api/pharmacy/medical-supplies/${data.medicalSupplies.eyeDrops.supply_id}`
					)
				);
				expect(found.body.name).toBe("Eye Drops 10ml");

				const unknown = await admin(
					request(app).get("/api/pharmacy/medical-supplies/999999")
				);
				expect(unknown.status).toBe(404);
			});

			it("creates (201) with manage_supplies, denies limited (403), deletes fresh (204)", async () => {
				const denied = await limited(
					request(app)
						.post("/api/pharmacy/medical-supplies")
						.send({
							name: "Denied Supply",
							is_obligatory_continuous: false,
							sale_quantity: 1
						})
				);
				expect(denied.status).toBe(403);

				const created = await suppliesMgr(
					request(app)
						.post("/api/pharmacy/medical-supplies")
						.send({
							name: "Route Supply",
							is_obligatory_continuous: false,
							sale_quantity: 5
						})
				);
				expect(created.status).toBe(201);
				const supplyId = created.body.supply_id as number;

				const deleted = await suppliesMgr(
					request(app).delete(
						`/api/pharmacy/medical-supplies/${supplyId}`
					)
				);
				expect(deleted.status).toBe(204);
			});
		});

		describe("medical supply shipments", () => {
			it("lists shipments and returns one by id", async () => {
				const list = await admin(
					request(app).get("/api/pharmacy/medical-supply-shipments")
				);
				expect(list.status).toBe(200);
				expect(list.body.length).toBe(2);

				const found = await admin(
					request(app).get(
						`/api/pharmacy/medical-supply-shipments/${data.medicalSupplyShipments.syringeMainWarehouse.shipment_id}`
					)
				);
				expect(found.body.supply_name).toBe(
					"Disposable Syringe 5ml"
				);
			});

			it("creates a shipment with manage_supplies (201) and denies limited (403)", async () => {
				const body = {
					supply_id: data.medicalSupplies.eyeDrops.supply_id,
					warehouse_id: data.warehouses.mainWarehouse.warehouse_id,
					quantity: 50,
					buy_price: 2,
					expiry_date: "2027-01-01",
					prices: [
						{
							pricelist_id: data.priceLists.standard.pricelist_id,
							price: 3
						}
					]
				};
				const denied = await limited(
					request(app)
						.post("/api/pharmacy/medical-supply-shipments")
						.send(body)
				);
				expect(denied.status).toBe(403);

				const created = await suppliesMgr(
					request(app)
						.post("/api/pharmacy/medical-supply-shipments")
						.send(body)
				);
				expect(created.status).toBe(201);
				expect(created.body.shipment_id).toBeGreaterThan(0);
			});
		});

		describe("medical supply usages", () => {
			it("lists usages, summary and available shipments", async () => {
				const list = await admin(
					request(app).get("/api/pharmacy/medical-supply-usages")
				);
				expect(list.status).toBe(200);
				expect(Array.isArray(list.body)).toBeTrue();

				const summary = await admin(
					request(app).get("/api/pharmacy/medical-supply-usages/summary")
				);
				expect(summary.status).toBe(200);
				expect(summary.body.totalUnitsDispensedAllTime).toBe(0);

				const available = await admin(
					request(app).get(
						`/api/pharmacy/medical-supply-usages/available-shipments/${data.medicalSupplies.disposableSyringe.supply_id}`
					)
				);
				expect(available.status).toBe(200);
				expect(available.body.length).toBe(1);
			});

			it("adds a supply to an admitted patient over HTTP (201), then removes it (204)", async () => {
				await PatientModel.admitPatient(
					{
						patient_id: data.patients.bobJohnson.patient_id,
						diagnosis: "E2E admission",
						attending_doctors: [data.doctors.johnSmith.doctor_id],
						attending_nurses: [data.employees.maryBrown.employee_id]
					},
					data.users.admin.user_id
				);

				const added = await patientsMgr(
					request(app)
						.post(
							`/api/pharmacy/medical-supply-usages/patient/${data.patients.bobJohnson.patient_id}`
						)
						.send({
							supply_id:
								data.medicalSupplies.disposableSyringe.supply_id,
							shipment_id:
								data.medicalSupplyShipments.syringeMainWarehouse
									.shipment_id,
							quantity: 2,
							price: 8
						})
				);
				expect(added.status).toBe(201);
				const usageId = added.body.usage_id as number;
				expect(usageId).toBeGreaterThan(0);

				const removed = await patientsMgr(
					request(app).delete(
						`/api/pharmacy/medical-supply-usages/patient/${data.patients.bobJohnson.patient_id}/${usageId}`
					)
				);
				expect(removed.status).toBe(204);
			});

			it("returns 401 unauthenticated on usage routes", async () => {
				const res = await request(app).get(
					"/api/pharmacy/medical-supply-usages"
				);
				expect(res.status).toBe(401);
			});
		});
	}
);
