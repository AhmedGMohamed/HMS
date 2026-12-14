import type { Request, Response } from "express";
import { MedicalSupplyUsageController } from "../../controllers/MedicalSupplyUsage.controller.js";
import MedicalSupplyUsageModel from "../../models/MedicalSupplyUsage.model.js";
import PatientModel from "../../models/Patient.model.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";

interface MockResponse {
	status: jasmine.Spy;
	json: jasmine.Spy;
	send: jasmine.Spy;
}

function makeResponse(): MockResponse {
	const json = jasmine.createSpy("json");
	const send = jasmine.createSpy("send");
	const status = jasmine
		.createSpy("status")
		.and.callFake(() => ({ json, send }));
	return { status, json, send };
}

function asResponse(response: MockResponse): Response {
	return response as unknown as Response;
}

function makeRequest(args: {
	params?: Record<string, string>;
	query?: Record<string, unknown>;
	body?: Record<string, unknown>;
	user?: { userId: number } | undefined;
}): Request {
	return {
		params: args.params ?? {},
		query: args.query ?? {},
		body: args.body ?? {},
		user: "user" in args ? args.user : { userId: 1 }
	} as unknown as Request;
}

function lastPayload(res: MockResponse): Record<string, unknown> {
	return res.json.calls.mostRecent().args[0] as Record<string, unknown>;
}

(process.env.NODE_ENV === "test" ? describe : xdescribe)(
	"MedicalSupplyUsageController",
	() => {
		const controller = new MedicalSupplyUsageController();
		let insertedData: TestData;
		let adminUser: { userId: number };

		beforeEach(async () => {
			await dbHelper.clearDatabase();
			insertedData = await dbHelper.seedDatabase();
			adminUser = { userId: insertedData.users.admin.user_id };
		});

		async function admitBob() {
			return PatientModel.admitPatient(
				{
					patient_id: insertedData.patients.bobJohnson.patient_id,
					diagnosis: "Controller admission",
					attending_doctors: [insertedData.doctors.johnSmith.doctor_id],
					attending_nurses: [insertedData.employees.maryBrown.employee_id]
				},
				adminUser.userId
			);
		}

		const supplyBody = () => ({
			supply_id: insertedData.medicalSupplies.disposableSyringe.supply_id,
			shipment_id:
				insertedData.medicalSupplyShipments.syringeMainWarehouse.shipment_id,
			quantity: 2,
			price: 8
		});

		describe("getAllMedicalSupplyUsages / getMedicalSupplyUsageById", () => {
			it("lists usages via res.json and fetches one by id", async () => {
				await admitBob();
				const addRes = makeResponse();
				await controller.addMedicalSupplyToPatient(
					makeRequest({
						params: {
							patientId: String(insertedData.patients.bobJohnson.patient_id)
						},
						body: supplyBody(),
						user: adminUser
					}),
					asResponse(addRes)
				);
				const usageId = lastPayload(addRes).usage_id as number;

				const all = makeResponse();
				await controller.getAllMedicalSupplyUsages(
					makeRequest({}),
					asResponse(all)
				);
				const allPayload = lastPayload(all) as unknown as Array<
					Record<string, unknown>
				>;
				expect(allPayload.length).toBe(1);
				expect(allPayload[0].supply_name).toBe(
					"Disposable Syringe 5ml"
				);

				const byId = makeResponse();
				await controller.getMedicalSupplyUsageById(
					makeRequest({ params: { id: String(usageId) } }),
					asResponse(byId)
				);
				expect(lastPayload(byId).usage_id).toBe(usageId);
			});

			it("returns 404 for an unknown usage id", async () => {
				const res = makeResponse();
				await controller.getMedicalSupplyUsageById(
					makeRequest({ params: { id: "999999" } }),
					asResponse(res)
				);
				expect(res.status).toHaveBeenCalledWith(404);
				expect(lastPayload(res)).toEqual({
					error: "Medical supply usage not found"
				});
			});
		});

		describe("addMedicalSupplyToPatient", () => {
			it("adds a supply to an admitted patient (201)", async () => {
				await admitBob();
				const res = makeResponse();
				await controller.addMedicalSupplyToPatient(
					makeRequest({
						params: {
							patientId: String(insertedData.patients.bobJohnson.patient_id)
						},
						body: supplyBody(),
						user: adminUser
					}),
					asResponse(res)
				);

				expect(res.status).toHaveBeenCalledWith(201);
				expect(lastPayload(res).usage_id).toBeGreaterThan(0);
			});

			it("rejects missing fields and non-positive quantities with 400", async () => {
				await admitBob();
				const missing = makeResponse();
				await controller.addMedicalSupplyToPatient(
					makeRequest({
						params: {
							patientId: String(insertedData.patients.bobJohnson.patient_id)
						},
						body: { supply_id: 1 },
						user: adminUser
					}),
					asResponse(missing)
				);
				expect(missing.status).toHaveBeenCalledWith(400);

				const zeroQty = makeResponse();
				await controller.addMedicalSupplyToPatient(
					makeRequest({
						params: {
							patientId: String(insertedData.patients.bobJohnson.patient_id)
						},
						body: { ...supplyBody(), quantity: 0 },
						user: adminUser
					}),
					asResponse(zeroQty)
				);
				expect(zeroQty.status).toHaveBeenCalledWith(400);
			});

			it("returns 400 for a patient who is not currently admitted", async () => {
				const res = makeResponse();
				await controller.addMedicalSupplyToPatient(
					makeRequest({
						params: {
							patientId: String(
								insertedData.patients.sarahInsurance.patient_id
							)
						},
						body: supplyBody(),
						user: adminUser
					}),
					asResponse(res)
				);
				expect(res.status).toHaveBeenCalledWith(400);
			});
		});

		describe("removeMedicalSupplyFromPatient", () => {
			it("removes a supply usage (204) and 404s unknown usages", async () => {
				await admitBob();
				const addRes = makeResponse();
				await controller.addMedicalSupplyToPatient(
					makeRequest({
						params: {
							patientId: String(insertedData.patients.bobJohnson.patient_id)
						},
						body: supplyBody(),
						user: adminUser
					}),
					asResponse(addRes)
				);
				const usageId = lastPayload(addRes).usage_id as number;

				const res = makeResponse();
				await controller.removeMedicalSupplyFromPatient(
					makeRequest({
						params: {
							patientId: String(insertedData.patients.bobJohnson.patient_id),
							usageId: String(usageId)
						},
						user: adminUser
					}),
					asResponse(res)
				);
				expect(res.status).toHaveBeenCalledWith(204);
				expect(res.send).toHaveBeenCalled();

				const unknown = makeResponse();
				await controller.removeMedicalSupplyFromPatient(
					makeRequest({
						params: {
							patientId: String(insertedData.patients.bobJohnson.patient_id),
							usageId: "999999"
						},
						user: adminUser
					}),
					asResponse(unknown)
				);
				expect(unknown.status).toHaveBeenCalledWith(404);
			});
		});

		describe("getPendingAdministrations / getUsageSummary", () => {
			it("returns pending administrations via res.json", async () => {
				// Arrange via the usage model (last_administered stays NULL,
				// which is what makes a usage pending; the PatientModel add
				// path stamps an administration time instead).
				await MedicalSupplyUsageModel.createMedicalSupplyUsage(
					{
						patient_id: insertedData.patients.johnPatient.patient_id,
						supply_id:
							insertedData.medicalSupplies.disposableSyringe.supply_id,
						patient_history_id:
							insertedData.patientHistories.johnPatient.patient_history_id,
						shipment_id:
							insertedData.medicalSupplyShipments.syringeMainWarehouse
								.shipment_id,
						quantity: 2,
						price: 8
					},
					adminUser.userId
				);

				const res = makeResponse();
				await controller.getPendingAdministrations(
					makeRequest({}),
					asResponse(res)
				);
				const payload = lastPayload(res) as unknown as Array<
					Record<string, unknown>
				>;
				expect(payload.length).toBe(1);
				expect(payload[0].supply_name).toBe("Disposable Syringe 5ml");
			});

			it("returns the usage summary via res.json", async () => {
				const res = makeResponse();
				await controller.getUsageSummary(makeRequest({}), asResponse(res));
				expect(lastPayload(res)).toEqual({
					totalUnitsDispensedAllTime: 0,
					totalUnitsDispensedLast30Days: 0,
					activeUsagesCount: 0,
					totalPatientsServed: 0
				});
			});
		});

		describe("getMedicalSupplyUsageHistory", () => {
			it("returns the paginated history envelope and filters by patient", async () => {
				await admitBob();
				await controller.addMedicalSupplyToPatient(
					makeRequest({
						params: {
							patientId: String(insertedData.patients.bobJohnson.patient_id)
						},
						body: supplyBody(),
						user: adminUser
					}),
					asResponse(makeResponse())
				);

				const res = makeResponse();
				await controller.getMedicalSupplyUsageHistory(
					makeRequest({ query: {} }),
					asResponse(res)
				);
				const payload = lastPayload(res) as {
					data: Array<Record<string, unknown>>;
					total: number;
				};
				expect(payload.total).toBe(1);
				expect(payload.data[0].supply_name).toBe(
					"Disposable Syringe 5ml"
				);

				const filtered = makeResponse();
				await controller.getMedicalSupplyUsageHistory(
					makeRequest({
						query: {
							patientId: String(
								insertedData.patients.bobJohnson.patient_id
							)
						}
					}),
					asResponse(filtered)
				);
				expect(
					(lastPayload(filtered) as { total: number }).total
				).toBe(1);

				const none = makeResponse();
				await controller.getMedicalSupplyUsageHistory(
					makeRequest({
						query: {
							patientId: String(
								insertedData.patients.johnPatient.patient_id
							)
						}
					}),
					asResponse(none)
				);
				expect((lastPayload(none) as { total: number }).total).toBe(0);
			});
		});

		describe("getAvailableShipments", () => {
			it("returns available shipments for a supply via res.json", async () => {
				const res = makeResponse();
				await controller.getAvailableShipments(
					makeRequest({
						params: {
							supplyId: String(
								insertedData.medicalSupplies.disposableSyringe.supply_id
							)
						}
					}),
					asResponse(res)
				);

				const payload = lastPayload(res) as unknown as Array<
					Record<string, unknown>
				>;
				expect(payload.length).toBe(1);
				expect(payload[0].warehouse_name).toBe("Main Warehouse");
				expect(payload[0].quantity).toBe(200);
			});
		});
	}
);
