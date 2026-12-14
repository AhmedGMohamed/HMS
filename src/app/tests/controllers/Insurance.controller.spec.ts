import type { Request, Response } from "express";
import InsuranceController from "../../controllers/insurance.controller.js";
import InsuranceModel from "../../models/Insurance.model.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";

interface MockResponse {
	status: jasmine.Spy;
	json: jasmine.Spy;
}

function makeResponse(): MockResponse {
	const json = jasmine.createSpy("json");
	const status = jasmine
		.createSpy("status")
		.and.callFake(() => ({ json }));
	return { status, json };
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
	"InsuranceController",
	() => {
		let insertedData: TestData;
		let medicareId: string;
		let adminUser: { userId: number };

		beforeEach(async () => {
			await dbHelper.clearDatabase();
			insertedData = await dbHelper.seedDatabase();
			medicareId = String(
				insertedData.insuranceCompanies.medicare.insurance_id
			);
			adminUser = { userId: insertedData.users.admin.user_id };
		});

		describe("getAllInsuranceCompanies", () => {
			it("returns the paginated envelope over seeded companies", async () => {
				const res = makeResponse();
				await InsuranceController.getAllInsuranceCompanies(
					makeRequest({ query: {} }),
					asResponse(res)
				);

				const payload = lastPayload(res) as {
					data: Array<Record<string, unknown>>;
					total: number;
				};
				expect(payload.total).toBe(2);
				expect(payload.data.length).toBe(2);
				const medicare = payload.data.find(
					(r) => r.name === "MediCare Insurance"
				)!;
				expect(Number(medicare.patient_count)).toBe(1);
			});

			it("filters by search text", async () => {
				const res = makeResponse();
				await InsuranceController.getAllInsuranceCompanies(
					makeRequest({ query: { q: "Medi" } }),
					asResponse(res)
				);

				const payload = lastPayload(res) as {
					data: Array<Record<string, unknown>>;
					total: number;
				};
				expect(payload.total).toBe(1);
				expect(payload.data[0].name).toBe("MediCare Insurance");
			});
		});

		describe("getInsuranceCompanyById", () => {
			it("returns the success envelope for a known company", async () => {
				const res = makeResponse();
				await InsuranceController.getInsuranceCompanyById(
					makeRequest({ params: { id: medicareId } }),
					asResponse(res)
				);

				const payload = lastPayload(res) as {
					success: boolean;
					data: Record<string, unknown>;
				};
				expect(payload.success).toBeTrue();
				expect(payload.data.name).toBe("MediCare Insurance");
				expect(Number(payload.data.patient_count)).toBe(1);
			});

			it("returns 400 for a non-numeric id and 404 for an unknown id", async () => {
				const bad = makeResponse();
				await InsuranceController.getInsuranceCompanyById(
					makeRequest({ params: { id: "abc" } }),
					asResponse(bad)
				);
				expect(bad.status).toHaveBeenCalledWith(400);

				const unknown = makeResponse();
				await InsuranceController.getInsuranceCompanyById(
					makeRequest({ params: { id: "999999" } }),
					asResponse(unknown)
				);
				expect(unknown.status).toHaveBeenCalledWith(404);
				expect(lastPayload(unknown).message).toBe(
					"Insurance company not found"
				);
			});
		});

		describe("createInsuranceCompany", () => {
			it("creates a company (201) with the trimmed name", async () => {
				const res = makeResponse();
				await InsuranceController.createInsuranceCompany(
					makeRequest({
						body: {
							name: "  New Insurer  ",
							pricelist_id: insertedData.priceLists.standard.pricelist_id
						}
					}),
					asResponse(res)
				);

				expect(res.status).toHaveBeenCalledWith(201);
				const payload = lastPayload(res) as {
					success: boolean;
					data: Record<string, unknown>;
				};
				expect(payload.success).toBeTrue();
				expect(payload.data.name).toBe("New Insurer");
			});

			it("rejects a missing name with 400", async () => {
				const res = makeResponse();
				await InsuranceController.createInsuranceCompany(
					makeRequest({ body: {} }),
					asResponse(res)
				);
				expect(res.status).toHaveBeenCalledWith(400);
			});

			it("rejects an over-long name with 400", async () => {
				const res = makeResponse();
				await InsuranceController.createInsuranceCompany(
					makeRequest({ body: { name: "x".repeat(256) } }),
					asResponse(res)
				);
				expect(res.status).toHaveBeenCalledWith(400);
			});
		});

		describe("updateInsuranceCompany", () => {
			it("updates the name (200 envelope)", async () => {
				const res = makeResponse();
				await InsuranceController.updateInsuranceCompany(
					makeRequest({
						params: { id: medicareId },
						body: { name: "Renamed Insurer" }
					}),
					asResponse(res)
				);

				const payload = lastPayload(res) as {
					success: boolean;
					data: Record<string, unknown>;
				};
				expect(payload.success).toBeTrue();
				expect(payload.data.name).toBe("Renamed Insurer");
			});

			it("rejects an empty name and a future clear date with 400", async () => {
				const empty = makeResponse();
				await InsuranceController.updateInsuranceCompany(
					makeRequest({
						params: { id: medicareId },
						body: { name: "   " }
					}),
					asResponse(empty)
				);
				expect(empty.status).toHaveBeenCalledWith(400);

				const future = makeResponse();
				await InsuranceController.updateInsuranceCompany(
					makeRequest({
						params: { id: medicareId },
						body: { last_cleared_date: "2999-01-01" }
					}),
					asResponse(future)
				);
				expect(future.status).toHaveBeenCalledWith(400);
				expect(lastPayload(future).message).toContain("future");
			});

			it("returns 400 for a non-numeric id", async () => {
				const res = makeResponse();
				await InsuranceController.updateInsuranceCompany(
					makeRequest({ params: { id: "abc" }, body: { name: "x" } }),
					asResponse(res)
				);
				expect(res.status).toHaveBeenCalledWith(400);
			});
		});

		describe("deleteInsuranceCompany", () => {
			it("deletes a freshly created company", async () => {
				const created = await InsuranceModel.createInsuranceCompany({
					name: "Deletable Insurer",
					pricelist_id: insertedData.priceLists.standard.pricelist_id
				});
				const res = makeResponse();
				await InsuranceController.deleteInsuranceCompany(
					makeRequest({ params: { id: String(created.insurance_id) } }),
					asResponse(res)
				);

				const payload = lastPayload(res) as { success: boolean };
				expect(payload.success).toBeTrue();
				expect(
					await InsuranceModel.getInsuranceCompanyById(
						created.insurance_id
					)
				).toBeNull();
			});

			it("returns 404 for an unknown company", async () => {
				const res = makeResponse();
				await InsuranceController.deleteInsuranceCompany(
					makeRequest({ params: { id: "999999" } }),
					asResponse(res)
				);
				expect(res.status).toHaveBeenCalledWith(404);
			});
		});

		describe("getPatientsByInsurance", () => {
			it("returns the seeded insured patients", async () => {
				const res = makeResponse();
				await InsuranceController.getPatientsByInsurance(
					makeRequest({ params: { id: medicareId } }),
					asResponse(res)
				);

				const payload = lastPayload(res) as {
					success: boolean;
					data: Array<Record<string, unknown>>;
				};
				expect(payload.success).toBeTrue();
				expect(payload.data.length).toBe(1);
				expect(payload.data[0].name).toBe("Sarah Insurance");
			});

			it("returns 400 for a non-numeric id", async () => {
				const res = makeResponse();
				await InsuranceController.getPatientsByInsurance(
					makeRequest({ params: { id: "abc" } }),
					asResponse(res)
				);
				expect(res.status).toHaveBeenCalledWith(400);
			});
		});

		describe("getAllInsurancePayments", () => {
			it("lists payments and filters by insurance_id query", async () => {
				await InsuranceModel.createInsurancePayment({
					insurance_id: insertedData.insuranceCompanies.medicare.insurance_id,
					payment_amount: 500,
					payment_from: "2026-01-01",
					payment_to: "2026-02-01",
					added_by_user_id: adminUser.userId
				});

				const all = makeResponse();
				await InsuranceController.getAllInsurancePayments(
					makeRequest({ query: {} }),
					asResponse(all)
				);
				const allPayload = lastPayload(all) as {
					data: Array<Record<string, unknown>>;
				};
				expect(allPayload.data.length).toBe(1);
				expect(allPayload.data[0].insurance_name).toBe(
					"MediCare Insurance"
				);

				const filtered = makeResponse();
				await InsuranceController.getAllInsurancePayments(
					makeRequest({ query: { insurance_id: medicareId } }),
					asResponse(filtered)
				);
				expect(
					(lastPayload(filtered) as { data: unknown[] }).data.length
				).toBe(1);

				const invalid = makeResponse();
				await InsuranceController.getAllInsurancePayments(
					makeRequest({ query: { insurance_id: "abc" } }),
					asResponse(invalid)
				);
				expect(invalid.status).toHaveBeenCalledWith(400);
			});
		});

		describe("createInsurancePayment", () => {
			const body = {
				payment_amount: 500,
				payment_from: "2026-01-01",
				payment_to: "2026-02-01"
			};

			it("records a payment for the route company (201)", async () => {
				const res = makeResponse();
				await InsuranceController.createInsurancePayment(
					makeRequest({
						params: { id: medicareId },
						body,
						user: adminUser
					}),
					asResponse(res)
				);

				expect(res.status).toHaveBeenCalledWith(201);
				const payload = lastPayload(res) as {
					success: boolean;
					data: Record<string, unknown>;
				};
				expect(payload.success).toBeTrue();
				expect(Number(payload.data.payment_amount)).toBe(500);
				expect(payload.data.added_by_user_id).toBe(adminUser.userId);
			});

			it("rejects a non-positive amount with 400", async () => {
				const res = makeResponse();
				await InsuranceController.createInsurancePayment(
					makeRequest({
						params: { id: medicareId },
						body: { ...body, payment_amount: 0 },
						user: adminUser
					}),
					asResponse(res)
				);
				expect(res.status).toHaveBeenCalledWith(400);
			});

			it("rejects a reversed payment period with 400", async () => {
				const res = makeResponse();
				await InsuranceController.createInsurancePayment(
					makeRequest({
						params: { id: medicareId },
						body: {
							...body,
							payment_from: "2026-02-01",
							payment_to: "2026-01-01"
						},
						user: adminUser
					}),
					asResponse(res)
				);
				expect(res.status).toHaveBeenCalledWith(400);
			});

			it("rejects a future payment period with 400", async () => {
				const res = makeResponse();
				await InsuranceController.createInsurancePayment(
					makeRequest({
						params: { id: medicareId },
						body: {
							...body,
							payment_from: "2999-01-01",
							payment_to: "2999-02-01"
						},
						user: adminUser
					}),
					asResponse(res)
				);
				expect(res.status).toHaveBeenCalledWith(400);
				expect(lastPayload(res).message).toContain("future");
			});
		});

		describe("deleteInsurancePayment", () => {
			it("deletes an existing payment and 404s unknown payments", async () => {
				const created = await InsuranceModel.createInsurancePayment({
					insurance_id: insertedData.insuranceCompanies.medicare.insurance_id,
					payment_amount: 500,
					payment_from: "2026-01-01",
					payment_to: "2026-02-01",
					added_by_user_id: adminUser.userId
				});

				const res = makeResponse();
				await InsuranceController.deleteInsurancePayment(
					makeRequest({
						params: { paymentId: String(created.payment_id) }
					}),
					asResponse(res)
				);
				expect(
					(lastPayload(res) as { success: boolean }).success
				).toBeTrue();

				const unknown = makeResponse();
				await InsuranceController.deleteInsurancePayment(
					makeRequest({ params: { paymentId: "999999" } }),
					asResponse(unknown)
				);
				expect(unknown.status).toHaveBeenCalledWith(404);
			});
		});

		describe("clearInsuranceBalance", () => {
			it("clears the balance at a past date", async () => {
				const res = makeResponse();
				await InsuranceController.clearInsuranceBalance(
					makeRequest({
						params: { id: medicareId },
						body: { clear_date: "2024-06-01" }
					}),
					asResponse(res)
				);

				const payload = lastPayload(res) as {
					success: boolean;
					data: Record<string, unknown>;
				};
				expect(payload.success).toBeTrue();
				expect(
					new Date(payload.data.last_cleared_date as string)
						.toISOString()
						.slice(0, 10)
				).toBe("2024-06-01");
			});

			it("rejects a missing clear date with 400", async () => {
				const res = makeResponse();
				await InsuranceController.clearInsuranceBalance(
					makeRequest({ params: { id: medicareId }, body: {} }),
					asResponse(res)
				);
				expect(res.status).toHaveBeenCalledWith(400);
			});
		});

		describe("generateInsuranceReport", () => {
			it("generates a report for a known company", async () => {
				const res = makeResponse();
				await InsuranceController.generateInsuranceReport(
					makeRequest({
						params: { id: medicareId },
						body: { start_date: "2024-01-01", end_date: "2025-01-01" }
					}),
					asResponse(res)
				);

				const payload = lastPayload(res) as {
					success: boolean;
					data: Record<string, unknown>;
				};
				expect(payload.success).toBeTrue();
				expect(payload.data.insurance_id).toBe(
					insertedData.insuranceCompanies.medicare.insurance_id
				);
			});

			it("rejects missing dates and reversed ranges with 400", async () => {
				const missing = makeResponse();
				await InsuranceController.generateInsuranceReport(
					makeRequest({ params: { id: medicareId }, body: {} }),
					asResponse(missing)
				);
				expect(missing.status).toHaveBeenCalledWith(400);

				const reversed = makeResponse();
				await InsuranceController.generateInsuranceReport(
					makeRequest({
						params: { id: medicareId },
						body: { start_date: "2025-01-01", end_date: "2024-01-01" }
					}),
					asResponse(reversed)
				);
				expect(reversed.status).toHaveBeenCalledWith(400);
			});
		});

		describe("getInsuranceStatistics", () => {
			it("returns seeded statistics in the success envelope", async () => {
				const res = makeResponse();
				await InsuranceController.getInsuranceStatistics(
					makeRequest({ params: { id: medicareId } }),
					asResponse(res)
				);

				const payload = lastPayload(res) as {
					success: boolean;
					data: Record<string, unknown>;
				};
				expect(payload.success).toBeTrue();
				expect(payload.data.total_patients).toBe(1);
				expect(payload.data.total_billed).toBe(0);
			});
		});

		describe("getInsuranceOutstanding", () => {
			it("returns the outstanding amount for a range", async () => {
				const res = makeResponse();
				await InsuranceController.getInsuranceOutstanding(
					makeRequest({
						params: { id: medicareId },
						query: { start_date: "2024-01-01", end_date: "2030-12-31" }
					}),
					asResponse(res)
				);

				const payload = lastPayload(res) as {
					success: boolean;
					data: Record<string, unknown>;
				};
				expect(payload.success).toBeTrue();
				expect(payload.data.outstanding_amount).toBe(0);
			});

			it("rejects missing dates with 400", async () => {
				const res = makeResponse();
				await InsuranceController.getInsuranceOutstanding(
					makeRequest({ params: { id: medicareId }, query: {} }),
					asResponse(res)
				);
				expect(res.status).toHaveBeenCalledWith(400);
			});
		});

		describe("generatePatientReport", () => {
			it("generates a patient report for an insured patient", async () => {
				const res = makeResponse();
				await InsuranceController.generatePatientReport(
					makeRequest({
						params: {
							id: medicareId,
							patientId: String(
								insertedData.patients.sarahInsurance.patient_id
							)
						},
						body: { start_date: "2024-01-01", end_date: "2025-01-01" }
					}),
					asResponse(res)
				);

				const payload = lastPayload(res) as {
					success: boolean;
					data: Record<string, unknown>;
				};
				expect(payload.success).toBeTrue();
				expect(payload.data.patient_id).toBe(
					insertedData.patients.sarahInsurance.patient_id
				);
			});

			it("rejects missing dates with 400", async () => {
				const res = makeResponse();
				await InsuranceController.generatePatientReport(
					makeRequest({
						params: {
							id: medicareId,
							patientId: String(
								insertedData.patients.sarahInsurance.patient_id
							)
						},
						body: {}
					}),
					asResponse(res)
				);
				expect(res.status).toHaveBeenCalledWith(400);
			});
		});
	}
);
