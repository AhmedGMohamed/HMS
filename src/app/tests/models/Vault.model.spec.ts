// src/app/tests/models/Vault.model.spec.ts
import vaultModel from "../../models/Vault.model.js";
import { query } from "../../models/database/connection.js";
import { dbHelper, TestData } from "../helpers/db.helper.js";

describe("VaultModel (new report endpoints)", () => {
	let insertedData: TestData;

	// Seeds use CURRENT_TIMESTAMP/CURRENT_DATE defaults (overridePgDate keeps
	// them wall-clock), so a same-day range exercises every endpoint boundary.
	// Local components, not toISOString (UTC): DB CURRENT_DATE is in the
	// session timezone (Africa/Cairo), which differs from UTC date between
	// 22:00-02:00 Cairo time.
	const todayNow = new Date();
	const TODAY = `${todayNow.getFullYear()}-${String(
		todayNow.getMonth() + 1
	).padStart(2, "0")}-${String(todayNow.getDate()).padStart(2, "0")}`;
	const wideRange = { startDate: "2024-01-01", endDate: "2030-12-31" };
	const todayRange = { startDate: TODAY, endDate: TODAY };
	const emptyRange = { startDate: "2020-01-01", endDate: "2020-01-01" };

	beforeAll(() => {
		expect(process.env.NODE_ENV).toBe("test");
	});

	beforeEach(async () => {
		insertedData = await dbHelper.seedDatabase();
	}, 120000);

	describe("getPatientMedicalTestsRevenue", () => {
		it("should return bills with positive medical tests amount in expected shape", async () => {
			const rows = await vaultModel.getPatientMedicalTestsRevenue(
				wideRange.startDate,
				wideRange.endDate
			);

			// Seed: bill[0] has medical_tests_amount=120, bill[1] has 0
			expect(rows.length).toBe(1);
			expect(rows[0]).toEqual(
				jasmine.objectContaining({
					patient_name: insertedData.patients.johnPatient.name,
					bill_id: insertedData.bills.johnsBill.bill_id,
					generated_at: jasmine.any(Date),
					medical_tests_amount: "120.00"
				})
			);
		});

		it("should be inclusive of rows on the end date (+1 day interval)", async () => {
			const rows = await vaultModel.getPatientMedicalTestsRevenue(
				todayRange.startDate,
				todayRange.endDate
			);

			expect(rows.length).toBe(1);
		});

		it("should return empty rows outside the date range", async () => {
			const rows = await vaultModel.getPatientMedicalTestsRevenue(
				emptyRange.startDate,
				emptyRange.endDate
			);

			expect(rows).toEqual([]);
		});

		it("should list same-timestamp bills newest first (bill_id tiebreaker)", async () => {
			// Both inserts run in this test's harness transaction, so the
			// generated_at DEFAULT (CURRENT_TIMESTAMP = transaction-start
			// time) ties exactly; bill_id DESC must break the tie.
			const insertBill = async () =>
				(
					await query(
						"INSERT INTO Bill (patient_id, total_amount, medical_tests_amount) VALUES ($1, 10, 5) RETURNING bill_id",
						[insertedData.patients.johnPatient.patient_id]
					)
				).rows[0].bill_id as number;
			const firstId = await insertBill();
			const secondId = await insertBill();
			expect(secondId).toBeGreaterThan(firstId);

			const rows = await vaultModel.getPatientMedicalTestsRevenue(
				wideRange.startDate,
				wideRange.endDate
			);
			const ours = rows.filter(
				(r) => r.bill_id === firstId || r.bill_id === secondId
			);
			expect(ours.map((r) => r.bill_id)).toEqual([secondId, firstId]);
		});
	});

	describe("getSupplyShipmentCosts", () => {
		it("should return supply shipments with computed total_cost", async () => {
			const rows = await vaultModel.getSupplyShipmentCosts(
				wideRange.startDate,
				wideRange.endDate
			);

			expect(rows.length).toBe(2);
			const first = rows[0];
			expect(first).toEqual(
				jasmine.objectContaining({
					supply_name: jasmine.any(String),
					manufacturer: jasmine.any(String),
					warehouse_name: jasmine.any(String)
				})
			);
			rows.forEach((row) => {
				expect(parseFloat(row.total_cost)).toBe(
					row.buy_quantity * row.buy_price
				);
			});
		});

		it("should not mix in drug shipments", async () => {
			const rows = await vaultModel.getSupplyShipmentCosts(
				wideRange.startDate,
				wideRange.endDate
			);

			expect(
				rows.every(
					(row) =>
						!insertedData.drugShipments.all.some(
							(ds) => ds.shipment_id === row.shipment_id
						)
				)
			).toBeTrue();
		});

		it("should be inclusive on bare DATE boundaries (received_date)", async () => {
			const rows = await vaultModel.getSupplyShipmentCosts(
				todayRange.startDate,
				todayRange.endDate
			);

			// received_date defaults to CURRENT_DATE → both seed rows included
			expect(rows.length).toBe(2);
		});
	});

	describe("getSupplySalesRevenue", () => {
		it("should exclude 'patient' transactions and map sale_type", async () => {
			const rows = await vaultModel.getSupplySalesRevenue(
				wideRange.startDate,
				wideRange.endDate
			);

			// Seed: (outside, 50@4.0), (check, 10@9.0); 'patient' excluded
			expect(rows.length).toBe(2);
			expect(
				rows.every(
					(row) =>
						row.transaction_type === "outside" ||
						row.transaction_type === "check"
				)
			).toBeTrue();

			const outside = rows.find(
				(row) => row.transaction_type === "outside"
			)!;
			const check = rows.find(
				(row) => row.transaction_type === "check"
			)!;
			expect(outside.sale_type).toBe("Outside Sale");
			expect(check.sale_type).toBe("Medical Check");
			expect(parseFloat(outside.total_revenue)).toBe(
				outside.quantity * outside.price
			);
		});

		it("should be inclusive of rows on the end date (+1 day interval)", async () => {
			const rows = await vaultModel.getSupplySalesRevenue(
				todayRange.startDate,
				todayRange.endDate
			);

			expect(rows.length).toBe(2);
		});

		it("should be ordered by timestamp descending", async () => {
			const rows = await vaultModel.getSupplySalesRevenue(
				wideRange.startDate,
				wideRange.endDate
			);

			for (let i = 1; i < rows.length; i++) {
				expect(
					new Date(rows[i - 1].timestamp).getTime()
				).toBeGreaterThanOrEqual(
					new Date(rows[i].timestamp).getTime()
				);
			}
		});
	});

	describe("getSupplySalesProfit", () => {
		it("should aggregate per supply with correct totals", async () => {
			const rows = await vaultModel.getSupplySalesProfit(
				wideRange.startDate,
				wideRange.endDate
			);

			// Only the eye-drops supply has out-of-patient transactions:
			// 50 @ 4.0 (outside) + 10 @ 9.0 (check) on its shipment;
			// the syringe supply's only transaction is 'patient' (excluded).
			expect(rows.length).toBe(1);
			const profit = rows[0];
			expect(profit.supply_id).toBe(
				insertedData.medicalSupplies.eyeDrops.supply_id
			);
			expect(profit.total_quantity_sold).toBe("60");
			expect(profit.total_revenue).toBe("290.00"); // 50*4 + 10*9
			expect(profit.total_cost).toBe("120.00"); // 60 * 2.0 buy_price
			expect(profit.total_profit).toBe("170.00");
			expect(profit.transaction_count).toBe("2");
		});

		it("should exclude 'patient' transactions from the aggregation", async () => {
			const rows = await vaultModel.getSupplySalesProfit(
				wideRange.startDate,
				wideRange.endDate
			);

			// 'patient' 10@8.0 excluded → qty stays 60, not 70
			expect(rows[0].total_quantity_sold).toBe("60");
		});
	});

	describe("getVaultSummary", () => {
		it("should roll up the seeded totals across every category", async () => {
			const summary = await vaultModel.getVaultSummary(
				wideRange.startDate,
				wideRange.endDate
			);

			expect(summary.patient_services_total).toBe(1100);
			expect(summary.patient_drugs_total).toBe(10);
			expect(summary.patient_supplies_total).toBe(0);
			expect(summary.patient_medical_tests_total).toBe(120);
			expect(summary.patient_payments_total).toBe(1800);
			expect(summary.patient_outstanding_total).toBe(500);
			expect(summary.patient_discounts_total).toBe(213);
			expect(summary.patient_vat_total).toBeCloseTo(54.6, 2);
			expect(summary.patient_admin_total).toBe(75);
			expect(summary.manual_additions_total).toBe(0);
			expect(summary.manual_deductions_total).toBe(0);
			expect(summary.manual_net_total).toBe(0);
			expect(summary.drug_shipment_costs_total).toBeCloseTo(12505.75, 2);
			expect(summary.drug_sales_revenue_total).toBe(2000);
			expect(summary.drug_sales_profit_total).toBe(750);
			expect(summary.supply_shipment_costs_total).toBe(1200);
			expect(summary.supply_sales_revenue_total).toBe(290);
			expect(summary.supply_sales_profit_total).toBe(170);
			expect(summary.wages_owed_total).toBe(8000);
			expect(summary.wages_paid_total).toBe(0);
			expect(summary.wages_outstanding_total).toBe(8000);
			expect(summary.insurance_payments_total).toBe(0);
			expect(summary.insurance_payment_count).toBe(0);
			expect(summary.insurance_payment_average).toBe(0);
			expect(summary.total_revenue).toBeCloseTo(4219.6, 2);
			expect(summary.total_expenses).toBeCloseTo(13705.75, 2);
			expect(summary.net_profit).toBeCloseTo(-9486.15, 2);
		});

		it("should return zeroed totals outside the date range", async () => {
			const summary = await vaultModel.getVaultSummary(
				emptyRange.startDate,
				emptyRange.endDate
			);

			expect(summary.total_revenue).toBe(0);
			expect(summary.total_expenses).toBe(0);
			expect(summary.net_profit).toBe(0);
			expect(summary.patient_payments_total).toBe(0);
		});
	});

	describe("getPatientServicesRevenue", () => {
		it("should sum service lines per bill in expected shape", async () => {
			const rows = await vaultModel.getPatientServicesRevenue(
				wideRange.startDate,
				wideRange.endDate
			);

			expect(rows.length).toBe(2);
			const john = rows.find(
				(r) => r.bill_id === insertedData.bills.johnsBill.bill_id
			)!;
			expect(john.patient_name).toBe("John Patient");
			expect(john.services_total).toBe("1000.00");
			expect(john.discount_amount).toBe("10.00");
			expect(john.paid_amount).toBe("1000.00");
			const bob = rows.find(
				(r) => r.bill_id === insertedData.bills.bobsBill.bill_id
			)!;
			expect(bob.services_total).toBe("100.00");
		});

		it("should return empty rows outside the date range", async () => {
			const rows = await vaultModel.getPatientServicesRevenue(
				emptyRange.startDate,
				emptyRange.endDate
			);
			expect(rows).toEqual([]);
		});
	});

	describe("getPatientDrugsRevenue", () => {
		it("should sum drug lines per bill in expected shape", async () => {
			const rows = await vaultModel.getPatientDrugsRevenue(
				wideRange.startDate,
				wideRange.endDate
			);

			expect(rows.length).toBe(1);
			expect(rows[0].bill_id).toBe(insertedData.bills.johnsBill.bill_id);
			expect(rows[0].patient_name).toBe("John Patient");
			expect(rows[0].drugs_total).toBe("10.00");
		});
	});

	describe("getPatientSuppliesRevenue", () => {
		it("should sum supply lines per bill once a supply line exists", async () => {
			// Seeded bill details carry no supply lines; add one to John's bill.
			await query(
				`INSERT INTO BillDetail (
					bill_id, medical_supply_shipment_id, quantity, unit_price, sale_type
				) VALUES ($1, $2, 2, 8.00, 'admitted')`,
				[
					insertedData.bills.johnsBill.bill_id,
					insertedData.medicalSupplyShipments.syringeMainWarehouse
						.shipment_id
				]
			);

			const rows = await vaultModel.getPatientSuppliesRevenue(
				wideRange.startDate,
				wideRange.endDate
			);

			expect(rows.length).toBe(1);
			expect(rows[0].bill_id).toBe(insertedData.bills.johnsBill.bill_id);
			expect(rows[0].supplies_total).toBe("16.00");
		});

		it("should list same-timestamp bills newest first (bill_id tiebreaker)", async () => {
			// Both bills are inserted in this test's harness transaction,
			// so generated_at (CURRENT_TIMESTAMP default) ties exactly;
			// bill_id DESC must break the tie.
			const insertBillWithSupplyLine = async () => {
				const inserted = await query(
					"INSERT INTO Bill (patient_id, total_amount, medical_tests_amount) VALUES ($1, 10, 0) RETURNING bill_id",
					[insertedData.patients.johnPatient.patient_id]
				);
				const billId = inserted.rows[0].bill_id as number;
				await query(
					`INSERT INTO BillDetail (
						bill_id, medical_supply_shipment_id, quantity, unit_price, sale_type
					) VALUES ($1, $2, 1, 8.00, 'admitted')`,
					[
						billId,
						insertedData.medicalSupplyShipments.syringeMainWarehouse
							.shipment_id
					]
				);
				return billId;
			};
			const firstId = await insertBillWithSupplyLine();
			const secondId = await insertBillWithSupplyLine();
			expect(secondId).toBeGreaterThan(firstId);

			const rows = await vaultModel.getPatientSuppliesRevenue(
				wideRange.startDate,
				wideRange.endDate
			);
			const ours = rows.filter(
				(r) => r.bill_id === firstId || r.bill_id === secondId
			);
			expect(ours.map((r) => r.bill_id)).toEqual([secondId, firstId]);
		});
	});

	describe("getPatientPayments", () => {
		it("should return bills with payments in the range", async () => {
			const rows = await vaultModel.getPatientPayments(
				wideRange.startDate,
				wideRange.endDate
			);

			expect(rows.length).toBe(2);
			const john = rows.find(
				(r) => r.bill_id === insertedData.bills.johnsBill.bill_id
			)!;
			expect(john.patient_name).toBe("John Patient");
			expect(john.payment_type).toBe("cash");
			expect(john.total_amount).toBe("1500.00");
			expect(john.paid_amount).toBe("1000.00");
		});
	});

	describe("getPatientOutstandingBalances", () => {
		it("should return only bills with a positive outstanding amount", async () => {
			const rows = await vaultModel.getPatientOutstandingBalances(
				wideRange.startDate,
				wideRange.endDate
			);

			// John's bill: 1500 - 1000 paid = 500 outstanding; Bob's is settled.
			expect(rows.length).toBe(1);
			expect(rows[0].bill_id).toBe(insertedData.bills.johnsBill.bill_id);
			expect(rows[0].outstanding_amount).toBe("500.00");
		});
	});

	describe("getPatientDiscounts", () => {
		it("should compute discount amounts per bill via bill financials", async () => {
			const rows = await vaultModel.getPatientDiscounts(
				wideRange.startDate,
				wideRange.endDate
			);

			expect(rows.length).toBe(2);
			const john = rows.find(
				(r) => r.bill_id === insertedData.bills.johnsBill.bill_id
			)!;
			expect(john.discount_type).toBe("percentage");
			expect(john.discount_amount).toBe(113);
			const bob = rows.find(
				(r) => r.bill_id === insertedData.bills.bobsBill.bill_id
			)!;
			expect(bob.discount_type).toBe("fixed");
			expect(bob.discount_amount).toBe(100);
		});
	});

	describe("getPatientVatAndAdminExpenses", () => {
		it("should compute VAT and carry administrative expenses per bill", async () => {
			const rows = await vaultModel.getPatientVatAndAdminExpenses(
				wideRange.startDate,
				wideRange.endDate
			);

			expect(rows.length).toBe(2);
			const john = rows.find(
				(r) => r.bill_id === insertedData.bills.johnsBill.bill_id
			)!;
			expect(john.vat_amount).toBeCloseTo(53.35, 2);
			expect(john.administrative_expenses).toBe(50);
			const bob = rows.find(
				(r) => r.bill_id === insertedData.bills.bobsBill.bill_id
			)!;
			expect(bob.vat_amount).toBeCloseTo(1.25, 2);
			expect(bob.administrative_expenses).toBe(25);
		});
	});

	describe("manual payments", () => {
		it("should start empty, create additions/deductions and list them newest first", async () => {
			const before = await vaultModel.getManualPayments(
				wideRange.startDate,
				wideRange.endDate
			);
			expect(before).toEqual([]);

			const addition = await vaultModel.createManualPayment({
				payment_amount: 500,
				payment_type: "addition",
				description: "probe addition"
			});
			expect(addition.payment_id).toBeGreaterThan(0);
			expect(addition.payment_amount).toBe("500.00");
			expect(addition.payment_type).toBe("addition");
			expect(addition.description).toBe("probe addition");

			const deduction = await vaultModel.createManualPayment({
				payment_amount: 125.5,
				payment_type: "deduction"
			});
			expect(deduction.payment_type).toBe("deduction");
			expect(deduction.description).toBeNull();

			const rows = await vaultModel.getManualPayments(
				wideRange.startDate,
				wideRange.endDate
			);
			expect(rows.length).toBe(2);
			expect(rows[0].payment_id).toBe(deduction.payment_id);
			expect(rows[1].payment_id).toBe(addition.payment_id);
		});
	});

	describe("getDrugShipmentCosts", () => {
		it("should return drug shipments with computed total_cost", async () => {
			const rows = await vaultModel.getDrugShipmentCosts(
				wideRange.startDate,
				wideRange.endDate
			);

			expect(rows.length).toBe(3);
			const insulin = rows.find(
				(r) => r.drug_name === "Insulin"
			)!;
			expect(insulin.total_cost).toBe("12500.00"); // 500 * 25.00
			expect(insulin.warehouse_name).toBe("Emergency Storage");
			rows.forEach((row) => {
				expect(parseFloat(row.total_cost)).toBe(
					row.buy_quantity * parseFloat(row.buy_price)
				);
			});
		});
	});

	describe("getDrugSalesRevenue", () => {
		it("should exclude 'patient' transactions and map sale_type", async () => {
			const rows = await vaultModel.getDrugSalesRevenue(
				wideRange.startDate,
				wideRange.endDate
			);

			// Seed: one 'outside' insulin sale 50@40; 'patient' paracetamol excluded.
			expect(rows.length).toBe(1);
			expect(rows[0].transaction_type).toBe("outside");
			expect(rows[0].drug_name).toBe("Insulin");
			expect(rows[0].sale_type).toBe("Outside Sale");
			expect(rows[0].total_revenue).toBe("2000.00");
		});
	});

	describe("getDrugSalesProfit", () => {
		it("should aggregate per drug with correct totals", async () => {
			const rows = await vaultModel.getDrugSalesProfit(
				wideRange.startDate,
				wideRange.endDate
			);

			expect(rows.length).toBe(1);
			expect(rows[0].drug_id).toBe(
				insertedData.drugCards.insulin.drug_id
			);
			expect(rows[0].total_quantity_sold).toBe("50");
			expect(rows[0].total_revenue).toBe("2000.00");
			expect(rows[0].total_cost).toBe("1250.00"); // 50 * 25.00 buy price
			expect(rows[0].total_profit).toBe("750.00");
			expect(rows[0].transaction_count).toBe("1");
		});
	});

	describe("getEmployeeWagesOwed", () => {
		it("should return issued non-void payments with paid flags", async () => {
			const rows = await vaultModel.getEmployeeWagesOwed(
				wideRange.startDate,
				wideRange.endDate
			);

			expect(rows.length).toBe(2);
			const john = rows.find(
				(r) =>
					r.employee_id ===
					insertedData.employees.johnSmith.employee_id
			)!;
			expect(john.payment_amount).toBe("5000.00");
			expect(john.is_paid).toBeTrue();
			const mary = rows.find(
				(r) =>
					r.employee_id ===
					insertedData.employees.maryBrown.employee_id
			)!;
			expect(mary.payment_amount).toBe("3000.00");
			expect(mary.is_paid).toBeFalse();
		});
	});

	describe("getEmployeeWagesPaid", () => {
		it("should return payments with a paid_timestamp in range", async () => {
			// Seeded payments carry no paid_timestamp; stamp John's as paid now.
			await query(
				"UPDATE EmployeePayment SET paid_timestamp = CURRENT_TIMESTAMP WHERE employee_id = $1 AND is_paid = true",
				[insertedData.employees.johnSmith.employee_id]
			);

			const rows = await vaultModel.getEmployeeWagesPaid(
				wideRange.startDate,
				wideRange.endDate
			);

			expect(rows.length).toBe(1);
			expect(rows[0].employee_name).toBe("Dr. John Smith");
			expect(rows[0].payment_amount).toBe("5000.00");
			expect(rows[0].paid_by).toBe("admin");
		});
	});

	describe("getInsurancePaymentsRevenue", () => {
		it("should return insurance payments with company and adder joined", async () => {
			await query(
				`INSERT INTO InsurancePayments (
					insurance_id, payment_amount, payment_from, payment_to, added_by_user_id
				) VALUES ($1, 777.00, CURRENT_DATE - INTERVAL '30 days', CURRENT_DATE, $2)`,
				[
					insertedData.insuranceCompanies.medicare.insurance_id,
					insertedData.users.admin.user_id
				]
			);

			const rows = await vaultModel.getInsurancePaymentsRevenue(
				wideRange.startDate,
				wideRange.endDate
			);

			expect(rows.length).toBe(1);
			expect(rows[0].insurance_name).toBe("MediCare Insurance");
			expect(rows[0].payment_amount).toBe("777.00");
			expect(rows[0].added_by).toBe("admin");
		});
	});
});
