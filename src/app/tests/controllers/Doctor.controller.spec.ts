import type { Request, Response } from "express";
import DoctorController from "../../controllers/Doctor.controller.js";
import DoctorModel from "../../models/Doctor.model.js";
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
}): Request {
	return {
		params: args.params ?? {},
		query: args.query ?? {},
		body: args.body ?? {}
	} as unknown as Request;
}

function lastPayload(res: MockResponse): Record<string, unknown> {
	return res.json.calls.mostRecent().args[0] as Record<string, unknown>;
}

(process.env.NODE_ENV === "test" ? describe : xdescribe)(
	"DoctorController",
	() => {
		let insertedData: TestData;

		beforeEach(async () => {
			await dbHelper.clearDatabase();
			insertedData = await dbHelper.seedDatabase();
		});

		const doctorBody = (overrides: Record<string, unknown> = {}) => ({
			name: "Dr. Controller Probe",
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

		describe("getAllDoctors", () => {
			it("returns the paginated envelope over seeded doctors", async () => {
				const res = makeResponse();
				await DoctorController.getAllDoctors(
					makeRequest({ query: {} }),
					asResponse(res)
				);

				expect(res.status).toHaveBeenCalledWith(200);
				const payload = lastPayload(res) as {
					data: Array<Record<string, unknown>>;
					total: number;
				};
				expect(payload.total).toBe(2);
				expect(payload.data.length).toBe(2);
			});

			it("filters by search and returns all rows with all=true", async () => {
				const searched = makeResponse();
				await DoctorController.getAllDoctors(
					makeRequest({ query: { search: "Sarah" } }),
					asResponse(searched)
				);
				const searchedPayload = lastPayload(searched) as {
					data: Array<Record<string, unknown>>;
					total: number;
				};
				expect(searchedPayload.total).toBe(1);
				expect(searchedPayload.data[0].name).toBe("Dr. Sarah Johnson");

				const all = makeResponse();
				await DoctorController.getAllDoctors(
					makeRequest({ query: { all: "true" } }),
					asResponse(all)
				);
				expect(
					(lastPayload(all) as { data: unknown[] }).data.length
				).toBe(2);
			});
		});

		describe("getDoctorById", () => {
			it("returns a doctor by id (200) and 404s unknown ids", async () => {
				const found = makeResponse();
				await DoctorController.getDoctorById(
					makeRequest({
						params: { id: String(insertedData.doctors.johnSmith.doctor_id) }
					}),
					asResponse(found)
				);
				expect(found.status).toHaveBeenCalledWith(200);
				expect(lastPayload(found).doctor_type).toBe("attending");

				const unknown = makeResponse();
				await DoctorController.getDoctorById(
					makeRequest({ params: { id: "999999" } }),
					asResponse(unknown)
				);
				expect(unknown.status).toHaveBeenCalledWith(404);
				expect(lastPayload(unknown)).toEqual({
					error: "Doctor not found"
				});
			});
		});

		describe("createDoctor", () => {
			it("creates a doctor (201) and applies service_prices overrides", async () => {
				const res = makeResponse();
				await DoctorController.createDoctor(
					makeRequest({
						body: doctorBody({
							service_prices: [
								{
									service_id: insertedData.services.roomService.service_id,
									price: 300
								}
							]
						})
					}),
					asResponse(res)
				);

				expect(res.status).toHaveBeenCalledWith(201);
				const created = lastPayload(res);
				expect(created.name).toBe("Dr. Controller Probe");
				const prices = await DoctorModel.getDoctorServicePrices(
					created.employee_id as number
				);
				expect(prices.length).toBe(1);
				expect(Number(prices[0].price)).toBe(300);
			});
		});

		describe("updateDoctor", () => {
			it("updates fields (200) and applies a null-price service removal", async () => {
				const doctorId = insertedData.doctors.johnSmith.doctor_id;
				await DoctorModel.setDoctorServicePrice(
					doctorId,
					insertedData.services.roomService.service_id,
					250
				);

				const res = makeResponse();
				await DoctorController.updateDoctor(
					makeRequest({
						params: { id: String(doctorId) },
						body: {
							name: "Dr. Renamed",
							service_prices: [
								{
									service_id: insertedData.services.roomService.service_id,
									price: null
								}
							]
						}
					}),
					asResponse(res)
				);

				expect(res.status).toHaveBeenCalledWith(200);
				expect(lastPayload(res).name).toBe("Dr. Renamed");
				expect(await DoctorModel.getDoctorServicePrices(doctorId)).toEqual(
					[]
				);
			});

			it("returns 404 for an unknown doctor", async () => {
				const res = makeResponse();
				await DoctorController.updateDoctor(
					makeRequest({
						params: { id: "999999" },
						body: { name: "Ghost" }
					}),
					asResponse(res)
				);
				expect(res.status).toHaveBeenCalledWith(404);
			});
		});

		describe("deleteDoctor", () => {
			it("deletes a freshly created doctor (204)", async () => {
				const created = await DoctorModel.createDoctor(
					doctorBody({ name: "Dr. Delete Probe" }) as never
				);
				const res = makeResponse();
				await DoctorController.deleteDoctor(
					makeRequest({
						params: { id: String(created.employee_id) }
					}),
					asResponse(res)
				);

				expect(res.status).toHaveBeenCalledWith(204);
				expect(res.send).toHaveBeenCalled();
				expect(
					await DoctorModel.getDoctorById(created.employee_id)
				).toBeNull();
			});
		});

		describe("searchDoctorsByName", () => {
			it("finds doctors by partial name via the q param", async () => {
				const res = makeResponse();
				await DoctorController.searchDoctorsByName(
					makeRequest({ query: { q: "Sarah" } }),
					asResponse(res)
				);

				expect(res.status).toHaveBeenCalledWith(200);
				const payload = lastPayload(res) as unknown as Array<
					Record<string, unknown>
				>;
				expect(payload.length).toBe(1);
				expect(payload[0].doctor_type).toBe("referring");
			});
		});

		describe("getDoctorServicePrices", () => {
			it("returns the doctor's overrides (200)", async () => {
				const doctorId = insertedData.doctors.johnSmith.doctor_id;
				await DoctorModel.setDoctorServicePrice(
					doctorId,
					insertedData.services.roomService.service_id,
					250.5
				);

				const res = makeResponse();
				await DoctorController.getDoctorServicePrices(
					makeRequest({ params: { id: String(doctorId) } }),
					asResponse(res)
				);

				expect(res.status).toHaveBeenCalledWith(200);
				const payload = lastPayload(res) as unknown as Array<
					Record<string, unknown>
				>;
				expect(payload.length).toBe(1);
				expect(Number(payload[0].price)).toBe(250.5);
			});
		});
	}
);
