import { ServiceModel } from "../../models/Service.model.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";
import { query } from "../../models/database/connection.js";

describe("ServiceModel", () => {
	let serviceModel: ServiceModel;
	let insertedData: TestData;

	beforeAll(() => {
		expect(process.env.NODE_ENV).toBe("test");
	});

	beforeEach(async () => {
		serviceModel = new ServiceModel();
		await dbHelper.clearDatabase();
		insertedData = await dbHelper.seedDatabase();
	});

	describe("getAllServices", () => {
		it("should return all services", async () => {
			const { rows, total } = await serviceModel.getAllServices();

			expect(total).toBe(4);
			expect(rows.length).toBe(4);
			expect(rows.some(s => s.name === "Room Service")).toBeTrue();
		});

		it("should return an empty page when no services exist", async () => {
			await dbHelper.clearDatabase();
			const { rows, total } = await serviceModel.getAllServices();
			expect(total).toBe(0);
			expect(rows.length).toBe(0);
		});

		it("should paginate with a stable total", async () => {
			const first = await serviceModel.getAllServices({
				offset: 0,
				limit: 2
			});
			expect(first.total).toBe(4);
			expect(first.rows.length).toBe(2);

			const second = await serviceModel.getAllServices({
				offset: 2,
				limit: 2
			});
			expect(second.total).toBe(4);
			expect(second.rows.length).toBe(2);

			const ids = new Set(
				[...first.rows, ...second.rows].map(s => s.service_id)
			);
			expect(ids.size).toBe(4);
		});

		it("should filter by search, type, price list, and drug", async () => {
			const byName = await serviceModel.getAllServices({
				search: "Room"
			});
			expect(byName.total).toBe(1);
			expect(byName.rows[0].name).toBe("Room Service");

			const byType = await serviceModel.getAllServices({
				serviceType: "daily"
			});
			expect(byType.total).toBe(2);

			const byPriceList = await serviceModel.getAllServices({
				pricelistId: insertedData.priceLists.standard.pricelist_id
			});
			expect(byPriceList.total).toBe(4);

			const drugName = insertedData.drugCards.paracetamol.name;
			const byDrug = await serviceModel.getAllServices({
				drug: drugName
			});
			expect(byDrug.total).toBe(1);
			expect(byDrug.rows[0].name).toBe("Monitoring");
		});

		it("should sort by name descending", async () => {
			const { rows } = await serviceModel.getAllServices({
				sort: "name",
				dir: "desc"
			});
			expect(rows[0].name).toBe("Room Service");
			expect(rows[rows.length - 1].name).toBe("ICU Care");
		});
	});

	describe("getServiceById", () => {
		it("should return service with prices and drugs", async () => {
			const service = insertedData.services.all.find(s => s.service_id == insertedData.serviceDrugs.paracetamol.service_id)!;
			const priceLists = insertedData.priceLists.all;

			const result = await serviceModel.getServiceById(
				service.service_id
			);
			
			expect(result).not.toBeNull();
			expect(result.name).toBe(service.name);
			expect(result.prices.length).toBe(priceLists.length);
			expect(result.drugs.length).toBeGreaterThan(0);
			expect(result.drugs.some(d => d.name)).toBeTrue()
		});

		it("should throw error for non-existent service", async () => {
			await expectAsync(
				serviceModel.getServiceById(99999)
			).toBeRejectedWithError("Service not found");
		});
	});

	describe("createService", () => {
		it("should create service with prices", async () => {
			const priceLists = insertedData.priceLists.all;

			const result = await serviceModel.createService({
				name: "New Service",
				auto_renew: false,
				auto_add_on_admission: false,
				service_type: "once",
				prices: priceLists.map((pl, ind) => ({
					pricelist_id: pl.pricelist_id,
					price: 100.0 + ind * 10,
					requires_prepayment: false
				}))
			});

			expect(result.name).toBe("New Service");

			const service = await serviceModel.getServiceById(result.service_id);
			expect(service.prices.length).toBe(priceLists.length);
		});

		it("should create service with drugs", async () => {
			const drug = insertedData.drugCards.paracetamol;
			const priceLists = insertedData.priceLists.all;

			const result = await serviceModel.createService({
				name: "New Service",
				auto_renew: false,
				auto_add_on_admission: false,
				service_type: "once",
				drugs: [drug.drug_id],
				prices: priceLists.map((pl, ind) => ({
					pricelist_id: pl.pricelist_id,
					price: 100.0 + ind * 10,
					requires_prepayment: false
				}))
			});

			expect(result.name).toBe("New Service");

			const service = await serviceModel.getServiceById(result.service_id);
			const serviceDrugs = service.drugs;
			expect(serviceDrugs.length).toBe(1);
			expect(
				serviceDrugs.find((d) => d.drug_id === drug.drug_id)?.drug_id
			).toBe(drug.drug_id);
		});

		it("should roll back the service insert when a price insert fails", async () => {
			await expectAsync(
				serviceModel.createService({
					name: "Rollback Service",
					auto_renew: false,
					auto_add_on_admission: false,
					service_type: "once",
					prices: [
						{
							pricelist_id: 999999,
							price: 100.0,
							requires_prepayment: false
						}
					]
				})
			).toBeRejected();

			const count = await query(
				"SELECT COUNT(*)::int AS count FROM Service WHERE name = $1",
				["Rollback Service"]
			);
			expect(count.rows[0].count).toBe(0);

			const leaked = await query(
				"SELECT COUNT(*)::int AS count FROM pg_stat_activity WHERE usename = current_user AND state = 'idle in transaction'"
			);
			expect(leaked.rows[0].count).toBe(0);
		});
	});

	describe("updateService", () => {
		it("should update service details", async () => {
			const service = insertedData.services.roomService;

			const result = await serviceModel.updateService({
				service_id: service.service_id,
				name: "Updated Service",
				auto_renew: true
			});

			expect(result.name).toBe("Updated Service");
			expect(result.auto_renew).toBeTrue();
			// Partial update (no prices): existing prices are preserved.
			expect(result.prices.length).toBe(3);
		});

		it("should update service prices", async () => {
			const service = insertedData.services.roomService;

			await serviceModel.updateService({
				service_id: service.service_id,
				prices: [
					{
						pricelist_id: insertedData.priceLists.standard.pricelist_id,
						price: 200.0,
						requires_prepayment: true,
						prepayment_type: "fixed",
						prepayment_amount: 50.0
					}
				]
			});

			const prices = await serviceModel.getServiceById(
				service.service_id
			)
			const updatedPrice = prices.prices.find(
				(p) => p.pricelist_id === insertedData.priceLists.standard.pricelist_id
			);
			expect(updatedPrice!.price).toBe(parseFloat("200.00"));
			expect(updatedPrice!.requires_prepayment).toBeTrue();
		});

		it("should update service drugs", async () => {
			const service = insertedData.services.all.find(s => s.service_id != insertedData.serviceDrugs.paracetamol.service_id)!;
			const drug = (await dbHelper.seedDrugCards(insertedData.users.admin.user_id)).find((d) => d.name === "Paracetamol")!;

			await serviceModel.updateService({
				service_id: service.service_id,
				drugs: [drug.drug_id]
			});

			const serviceDrugs = await serviceModel.getServiceDrugs(
				service.service_id
			);
			expect(serviceDrugs.length).toBe(1);
			expect(serviceDrugs.some((d) => d.drug_id === drug.drug_id)).toBeTrue();
			// Partial update (no prices): existing prices are preserved.
			const after = await serviceModel.getServiceById(service.service_id);
			expect(after.prices.length).toBe(3);
		});

		it("should apply a full payload (details, prices and drugs together)", async () => {
			const service = insertedData.services.roomService;

			const result = await serviceModel.updateService({
				service_id: service.service_id,
				name: "Fully Updated Service",
				auto_renew: false,
				prices: [
					{
						pricelist_id: insertedData.priceLists.standard.pricelist_id,
						price: 200.0,
						requires_prepayment: true,
						prepayment_type: "fixed",
						prepayment_amount: 50.0
					}
				],
				drugs: [insertedData.drugCards.insulin.drug_id]
			});

			expect(result.name).toBe("Fully Updated Service");
			expect(result.auto_renew).toBeFalse();
			// Full-replace: only the submitted pricelist price remains.
			expect(result.prices.length).toBe(1);
			expect(parseFloat(result.prices[0].price as unknown as string)).toBe(200);
			const serviceDrugs = await serviceModel.getServiceDrugs(
				service.service_id
			);
			expect(serviceDrugs.length).toBe(1);
			expect(serviceDrugs[0].drug_id).toBe(
				insertedData.drugCards.insulin.drug_id
			);
		});

		it("should roll back rename and price changes when drug association fails", async () => {
			const service = insertedData.services.roomService;

			await expectAsync(
				serviceModel.updateService({
					service_id: service.service_id,
					name: "Rolled Back Name",
					prices: [
						{
							pricelist_id: insertedData.priceLists.standard.pricelist_id,
							price: 999.0,
							requires_prepayment: false
						}
					],
					drugs: [999999]
				})
			).toBeRejected();

			const after = await serviceModel.getServiceById(service.service_id);
			expect(after.name).toBe(service.name);

			const leaked = await query(
				"SELECT COUNT(*)::int AS count FROM pg_stat_activity WHERE usename = current_user AND state = 'idle in transaction'"
			);
			expect(leaked.rows[0].count).toBe(0);
		});
	});

	describe("deleteService", () => {
		it("should delete an unreferenced service", async () => {
			const created = await serviceModel.createService({
				name: "Deletable Service",
				auto_renew: false,
				auto_add_on_admission: false,
				service_type: "once",
				prices: []
			});

			await serviceModel.deleteService(created.service_id);

			await expectAsync(
				serviceModel.getServiceById(created.service_id)
			).toBeRejectedWithError("Service not found");
		});

		it("should refuse to delete a referenced service and keep it", async () => {
			const service = insertedData.services.roomService;

			await expectAsync(
				serviceModel.deleteService(service.service_id)
			).toBeRejectedWithError(/Cannot delete this service/);

			const after = await serviceModel.getServiceById(service.service_id);
			expect(after.service_id).toBe(service.service_id);
		});
	});

	describe("updateServiceDrugs", () => {
		it("should replace associations and clear them with an empty list", async () => {
			const service = insertedData.services.medicalCheck;
			const drug = insertedData.drugCards.paracetamol;

			await serviceModel.updateServiceDrugs(service.service_id, [drug.drug_id]);
			let drugs = await serviceModel.getServiceDrugs(service.service_id);
			expect(drugs.map((d) => d.drug_id)).toEqual([drug.drug_id]);

			await serviceModel.updateServiceDrugs(service.service_id, []);
			drugs = await serviceModel.getServiceDrugs(service.service_id);
			expect(drugs.length).toBe(0);
		});

		it("should roll back association changes when an insert fails", async () => {
			const service = insertedData.services.medicalCheck;
			const drug = insertedData.drugCards.paracetamol;

			await serviceModel.updateServiceDrugs(service.service_id, [drug.drug_id]);

			await expectAsync(
				serviceModel.updateServiceDrugs(service.service_id, [999999])
			).toBeRejected();

			const drugs = await serviceModel.getServiceDrugs(service.service_id);
			expect(drugs.map((d) => d.drug_id)).toEqual([drug.drug_id]);

			const leaked = await query(
				"SELECT COUNT(*)::int AS count FROM pg_stat_activity WHERE usename = current_user AND state = 'idle in transaction'"
			);
			expect(leaked.rows[0].count).toBe(0);
		});
	});

	describe("addServiceToPatient", () => {
		it("should add an active patient service", async () => {
			const patient = insertedData.patients.johnPatient;
			const service = insertedData.services.medicalCheck;

			const result = await serviceModel.addServiceToPatient(
				patient.patient_id,
				service.service_id
			);

			expect(result.patient_id).toBe(patient.patient_id);
			expect(result.service_id).toBe(service.service_id);
			expect(result.is_active).toBeTrue();
		});

		it("should reject an unknown service without inserting or leaking", async () => {
			const patient = insertedData.patients.johnPatient;

			await expectAsync(
				serviceModel.addServiceToPatient(patient.patient_id, 999999)
			).toBeRejectedWithError("Service not found");

			const count = await query(
				"SELECT COUNT(*)::int AS count FROM ActivePatientService WHERE patient_id = $1 AND service_id = 999999",
				[patient.patient_id]
			);
			expect(count.rows[0].count).toBe(0);

			const leaked = await query(
				"SELECT COUNT(*)::int AS count FROM pg_stat_activity WHERE usename = current_user AND state = 'idle in transaction'"
			);
			expect(leaked.rows[0].count).toBe(0);
		});
	});

	describe("searchServices", () => {
		it("should find services by exact name match", async () => {
			const result = await serviceModel.searchServices("Room Service");
			expect(result.length).toBe(1);
			expect(result[0].name).toBe("Room Service");
		});

		it("should find services by partial name match", async () => {
			const result = await serviceModel.searchServices("Service");
			expect(result.length).toBe(1);
			expect(result[0].name).toBe("Room Service");
		});

		it("should return empty array for no matches", async () => {
			const result = await serviceModel.searchServices("NonExistent");
			expect(result.length).toBe(0);
		});
	});

	afterAll(async () => {
		await dbHelper.clearDatabase();
	});
});
