// src/app/cron/patientAutoRenewalCron.ts
import { CronJob } from "cron";
import { query, withTransaction, executorFromClient, type QueryExecutor } from "../models/database/connection.js";
import PatientModel from "../models/Patient.model.js";
import { CreateEmployeePaymentDTO, PaymentPatientAssociation } from "../utils/types/employees.js";
import EmployeePaymentModel from "../models/EmployeePayment.model.js";

export class PatientAutoRenewalCron {
	private serviceRenewalJob: CronJob;
	private drugAdministrationJob: CronJob;
	private medicalSupplyAdministrationJob: CronJob;
	private readonly nowProvider: () => Date;

	constructor(nowProvider: () => Date = () => new Date()) {
		this.nowProvider = nowProvider;
		// Run service renewal every hour
		this.serviceRenewalJob = new CronJob(
			"0 * * * * *", // Every minute
			this.processServiceRenewals.bind(this),
			null,
			false,
			"system"
		);

		// Run drug administration check every minute
		this.drugAdministrationJob = new CronJob(
			"0 * * * * *", // Every minute
			this.processDrugAdministrations.bind(this),
			null,
			false,
			"system"
		);

		// Run medical supply administration check every minute
		this.medicalSupplyAdministrationJob = new CronJob(
			"0 * * * * *", // Every minute
			this.processMedicalSupplyAdministrations.bind(this),
			null,
			false,
			"system"
		);
	}

	start() {
		console.log("Starting patient auto-renewal cron jobs...");
		this.serviceRenewalJob.start();
		this.drugAdministrationJob.start();
		this.medicalSupplyAdministrationJob.start();
	}

	stop() {
		console.log("Stopping patient auto-renewal cron jobs...");
		this.serviceRenewalJob.stop();
		this.drugAdministrationJob.stop();
		this.medicalSupplyAdministrationJob.stop();
	}

	// Internal-public (test seam): entry points below are called by the
	// cron jobs and directly by specs with an injected clock.
	async processServiceRenewals(): Promise<void> {
		try {
			console.log("Processing service renewals...");

			// Get services that need renewal
			const renewalServicesSql = `
				SELECT 
				    aps.active_service_id,
				    aps.patient_id,
				    aps.service_id,
				    aps.start_date,
				    aps.last_renewed,
				    COALESCE(aps.last_renewed, aps.start_date) AS effective_last,
				    s.name as service_name,
				    s.service_type,
				    s.auto_renew,
				    ph.bill_id,
				    sp.price,
				    CASE 
				        WHEN s.service_type = 'hourly' THEN 3600
				        WHEN s.service_type = 'daily' THEN 86400
				        ELSE 0
				    END AS seconds_per_period,
				    CASE 
				        WHEN s.service_type = 'hourly' THEN INTERVAL '1 hour'
				        WHEN s.service_type = 'daily' THEN INTERVAL '1 day'
				        ELSE INTERVAL '0'
				    END AS interval_period,
				    CASE
				        WHEN s.service_type = 'hourly' THEN 
				            FLOOR(EXTRACT(EPOCH FROM (($1::timestamptz AT TIME ZONE 'Africa/Cairo')::TIMESTAMP - COALESCE(aps.last_renewed, aps.start_date))) / 3600)
				        WHEN s.service_type = 'daily' THEN 
				            CASE 
				                WHEN DATE($1::timestamptz AT TIME ZONE 'Africa/Cairo') = DATE(COALESCE(aps.last_renewed, aps.start_date)) THEN 1
				                ELSE (($1::timestamptz AT TIME ZONE 'Africa/Cairo')::DATE - DATE(COALESCE(aps.last_renewed, aps.start_date)))::INTEGER
				            END
				        ELSE 0
				    END AS number_of_periods
				FROM ActivePatientService aps
				JOIN Service s ON aps.service_id = s.service_id
				JOIN Patient p ON aps.patient_id = p.patient_id
				JOIN PatientHistory ph ON p.patient_id = ph.patient_id 
				    AND ph.discharge_time IS NULL
				JOIN ServicePrice sp ON s.service_id = sp.service_id
				    AND sp.pricelist_id = ph.pricelist_id
				WHERE 
				    aps.is_active = true
				    AND p.is_active = true
				    AND s.auto_renew = true
				    AND s.service_type IN ('hourly', 'daily')
				    AND (
				        (s.service_type = 'hourly' AND FLOOR(EXTRACT(EPOCH FROM (($1::timestamptz AT TIME ZONE 'Africa/Cairo')::TIMESTAMP - COALESCE(aps.last_renewed, aps.start_date))) / 3600) >= 1)
				        OR 
				        (s.service_type = 'daily' 
				         AND EXTRACT(HOUR FROM ($1::timestamptz AT TIME ZONE 'Africa/Cairo')) >= 12
				         AND COALESCE(aps.last_renewed, aps.start_date) < (($1::timestamptz AT TIME ZONE 'Africa/Cairo')::DATE + INTERVAL '12 hours')::TIMESTAMP)
				    );
            `;

			// Injected clock drives every Cairo-time comparison in the SQL above.
			const renewalServices = await query(renewalServicesSql, [
				this.nowProvider()
			]);

			for (const service of renewalServices.rows) {
				await this.renewService(service);
			}

			console.log(
				`Processed ${renewalServices.rows.length} service renewals`
			);
		} catch (error) {
			console.error("Error processing service renewals:", error);
		}
	}

	private async renewService(serviceInfo: any) : Promise<void> {
		try {
			return await withTransaction(async (client) =>
				this.renewServiceTx(serviceInfo, executorFromClient(client))
			);
		} catch {
			// Error already logged in renewServiceTx; swallow to preserve pre-migration behavior
		}
	}
	private async renewServiceTx(serviceInfo: any, exec: QueryExecutor) : Promise<void> {
		try {

			// Add new bill detail for the renewed service
			const billDetailSql = `
                INSERT INTO BillDetail (
                    bill_id, active_service_id, service_id, quantity, unit_price, 
                    charge_type, sale_type, generated_at
                ) VALUES ($1, $2, $3, $4, $5, 'service', 'admitted', CURRENT_TIMESTAMP)
                RETURNING *;
            `;

			await exec(billDetailSql, [
				serviceInfo.bill_id,
				serviceInfo.active_service_id,
				serviceInfo.service_id,
				serviceInfo.number_of_periods,
				serviceInfo.price
			]);

			// Update bill total
			await exec(
				`UPDATE Bill 
                 SET total_amount = (
                     SELECT COALESCE(SUM(quantity * unit_price), 0)
                     FROM BillDetail 
                     WHERE bill_id = $1
                 ),
                 updated_at = CURRENT_TIMESTAMP
                 WHERE bill_id = $1`,
				[serviceInfo.bill_id]
			);

			// Handle service drugs if any
			await this.addServiceDrugsForRenewalTx(
				serviceInfo.patient_id,
				serviceInfo.service_id,
				serviceInfo.bill_id,
				serviceInfo.number_of_periods
			, exec);

			// Update last_renewed = effective_last + number_of_periods * interval_period
			await exec(
				`UPDATE ActivePatientService 
                 SET last_renewed = $1::TIMESTAMP + ($2::INTEGER * $3::INTERVAL)
                 WHERE active_service_id = $4`,
				[
					serviceInfo.effective_last,
					parseInt(serviceInfo.number_of_periods),
					serviceInfo.interval_period,
					serviceInfo.active_service_id
				]
			);

			// Create Doctor Service Payment for Renewal
			// We need to fetch the current admission details to get the doctor assignments
			const currentAdmission = await PatientModel.getCurrentAdmission(serviceInfo.patient_id, exec);
			if (currentAdmission) {
				const doctors = await exec(`
                    SELECT d.doctor_id, d.doctor_type, e.extra_payment_type, e.percentage_scope, dsp.price
                    FROM PatientDoctor pd
                    JOIN Doctor d ON pd.doctor_id = d.doctor_id
                    JOIN Employee e ON d.doctor_id = e.employee_id
                    JOIN DoctorServicePrice dsp ON d.doctor_id = dsp.doctor_id AND dsp.service_id = $1
                    WHERE pd.patient_id = $2 AND pd.unassigned_at IS NULL
                `, [serviceInfo.service_id, serviceInfo.patient_id]);

				for (const doctor of doctors.rows) {
					// Only create payment if price > 0
					if (doctor.price > 0) {
						const amount = doctor.price * parseFloat(serviceInfo.number_of_periods);
						const payment: CreateEmployeePaymentDTO = {
							employee_id: doctor.doctor_id,
							payment_amount: 0.0,
							payment_type: "service",
							extra_payment_type: doctor.extra_payment_type || "per_patient",
							extra_amount: amount,
							percentage_scope: doctor.percentage_scope,
							paid_by_user_id: null
						};

						const workDate = new Date().toISOString().split("T")[0];

						const associations: PaymentPatientAssociation[] = [
							{
								patient_id: serviceInfo.patient_id,
								patient_history_id: currentAdmission.patient_history_id,
								work_date: workDate,
								hours_worked: 0.0,
								payment_amount: amount,
								payment_type: "service",
								active_service_id: serviceInfo.active_service_id
							}
						];

						await EmployeePaymentModel.createPaymentWithPatients(
							payment,
							associations
						, exec);
					}
				}
			}


			console.log(
				`Renewed service ${serviceInfo.service_name} for patient ${serviceInfo.patient_id}`
			);
		} catch (error) {
			console.error(
				`Error renewing service ${serviceInfo.service_id} for patient ${serviceInfo.patient_id}:`,
				error
			);
			throw error;
		}
	}
	async processDrugAdministrations(): Promise<void> {
		try {
			console.log("Processing drug administrations...");

			// Get drugs that need administration
			const pendingDrugsSql = `
                SELECT 
                    du.usage_id,
                    du.patient_id,
                    du.drug_id,
                    du.remaining_quantity,
                    du.last_administered,
                    dc.name as drug_name,
                    dc.frequency,
                    dc.is_obligatory_continuous,
                    dc.sale_quantity,
                    ph.bill_id,
                    p.name as patient_name,
                    COALESCE(
                        du.last_administered + dc.frequency::interval,
                        CURRENT_TIMESTAMP
                    ) as next_administration
                FROM DrugUsage du
                JOIN DrugCard dc ON du.drug_id = dc.drug_id
                JOIN Patient p ON du.patient_id = p.patient_id
                JOIN PatientHistory ph ON p.patient_id = ph.patient_id 
                    AND ph.discharge_time IS NULL
					AND du.patient_history_id = ph.patient_history_id
                WHERE 
                    du.remaining_quantity > 0
                    AND p.is_active = true
                    AND dc.frequency IS NOT NULL
                    AND (
                        du.last_administered IS NULL
                        OR CURRENT_TIMESTAMP >= du.last_administered + dc.frequency::interval
                    );
            `;

			const pendingDrugs = await query(pendingDrugsSql);

			for (const drugUsage of pendingDrugs.rows) {
				await this.administerDrug(drugUsage);
			}

			// Check for drugs that need replenishment
			await this.checkDrugReplenishment();

			console.log(
				`Processed ${pendingDrugs.rows.length} drug administrations`
			);
		} catch (error) {
			console.error("Error processing drug administrations:", error);
		}
	}

	private async administerDrug(drugUsage: any) : Promise<void> {
		try {
			return await withTransaction(async (client) =>
				this.administerDrugTx(drugUsage, executorFromClient(client))
			);
		} catch {
			// Error already logged in administerDrugTx; swallow to preserve pre-migration behavior
		}
	}
	private async administerDrugTx(drugUsage: any, exec: QueryExecutor) : Promise<void> {
		try {

			// Update last administered time and reduce remaining quantity by 1
			await exec(
				`UPDATE DrugUsage 
                 SET last_administered = CURRENT_TIMESTAMP,
                     remaining_quantity = remaining_quantity - 1
                 WHERE usage_id = $1`,
				[drugUsage.usage_id]
			);

			console.log(
				`Administered ${drugUsage.drug_name} to patient ${drugUsage.patient_name}`
			);

		} catch (error) {
			console.error(
				`Error administering drug ${drugUsage.drug_name} to patient ${drugUsage.patient_id}:`,
				error
			);
			throw error;
		}
	}
	private async checkDrugReplenishment(): Promise<void> {
		try {
			// Get drugs that need replenishment (remaining quantity <= 0 and patient still active)
			const replenishmentSql = `
                SELECT DISTINCT ON (du.patient_id, du.drug_id)
                    du.usage_id,
                    du.patient_id,
                    du.drug_id,
                    du.remaining_quantity,
                    dc.name as drug_name,
                    dc.sale_quantity,
                    dc.is_obligatory_continuous,
                    ph.bill_id,
                    p.name as patient_name
                FROM DrugUsage du
                JOIN DrugCard dc ON du.drug_id = dc.drug_id
                JOIN Patient p ON du.patient_id = p.patient_id
                JOIN PatientHistory ph ON p.patient_id = ph.patient_id 
                    AND ph.discharge_time IS NULL
					AND du.patient_history_id = ph.patient_history_id
                WHERE 
                    du.remaining_quantity <= 0
                    AND p.is_active = true
                    AND dc.is_obligatory_continuous = true
					AND NOT EXISTS (
				        SELECT 1 
				        FROM DrugUsage du2 
				        WHERE du2.patient_history_id = du.patient_history_id 
				            AND du2.drug_id = du.drug_id 
				            AND du2.remaining_quantity > 0
				    )
				ORDER BY du.patient_id, du.drug_id, du.usage_id DESC;
            `;

			const replenishmentDrugs = await query(replenishmentSql);

			for (const drugInfo of replenishmentDrugs.rows) {
				await this.replenishDrug(drugInfo);
			}

			if (replenishmentDrugs.rows.length > 0) {
				console.log(
					`Replenished ${replenishmentDrugs.rows.length} drugs`
				);
			}
		} catch (error) {
			console.error("Error checking drug replenishment:", error);
		}
	}

	private async replenishDrug(drugInfo: any) : Promise<void> {
		try {
			return await withTransaction(async (client) =>
				this.replenishDrugTx(drugInfo, executorFromClient(client))
			);
		} catch {
			// Error already logged in replenishDrugTx; swallow to preserve pre-migration behavior
		}
	}
	private async replenishDrugTx(drugInfo: any, exec: QueryExecutor) : Promise<void> {
		try {

			// Get system user ID
			const systemUserId = await this.getSystemUserId(exec);
			if (!systemUserId) {
				throw new Error("System user not found");
			}

			// Get available shipments (FIFO - First to expire, first out)
			const availableShipmentsSql = `
        	    SELECT ds.*, sp.price
        	    FROM DrugShipment ds
        	    JOIN ShipmentPrice sp ON ds.shipment_id = sp.shipment_id
        	    JOIN PriceList pl ON sp.pricelist_id = pl.pricelist_id
        	    WHERE ds.drug_id = $1 AND ds.quantity > 0 AND pl.is_default = true
        	    ORDER BY ds.expiry_date ASC;
        	`;
			const shipmentsResult = await exec(availableShipmentsSql, [
				drugInfo.drug_id
			]);

			if (shipmentsResult.rows.length === 0) {
				console.warn(
					`No available shipments for drug ${drugInfo.drug_name} - patient ${drugInfo.patient_id}`
				);
				return;
			}

			let remainingQuantity = drugInfo.sale_quantity;

			for (const shipment of shipmentsResult.rows) {
				if (remainingQuantity <= 0) break;

				const quantityToDispense = Math.min(
					remainingQuantity,
					shipment.quantity
				);

				// Create drug transaction
				const transactionSql = `
            	    INSERT INTO DrugTransaction (
            	        shipment_id, transaction_type, quantity, price, created_by_user_id, patient_id
            	    ) VALUES ($1, 'patient', $2, $3, $4, $5)
            	    RETURNING transaction_id;
				`;
				const transactionResult = await exec(transactionSql, [
					shipment.shipment_id,
					quantityToDispense,
					shipment.price,
					systemUserId,
					drugInfo.patient_id
				]);

				// Update shipment quantity
				await exec(
					"UPDATE DrugShipment SET quantity = quantity - $1 WHERE shipment_id = $2",
					[quantityToDispense, shipment.shipment_id]
				);

				const currentAdmission = await PatientModel.getCurrentAdmission(
					drugInfo.patient_id
				, exec);

				// Create new drug usage record
				await exec(
					`INSERT INTO DrugUsage (
						patient_id, drug_id, transaction_id, patient_history_id, remaining_quantity, last_administered
					) VALUES ($1, $2, $3, $4, $5, CURRENT_TIMESTAMP)`,
					[
						drugInfo.patient_id,
						drugInfo.drug_id,
						transactionResult.rows[0].transaction_id,
						currentAdmission!.patient_history_id,
						quantityToDispense
					]
				);

				// Add to bill details
				await exec(
					`INSERT INTO BillDetail (
                	    bill_id, drug_shipment_id, quantity, unit_price, 
                	    charge_type, sale_type, generated_at
                	) VALUES ($1, $2, $3, $4, 'drug', 'admitted', CURRENT_TIMESTAMP)`,
					[
						drugInfo.bill_id,
						shipment.shipment_id,
						quantityToDispense,
						shipment.price
					]
				);

				remainingQuantity -= quantityToDispense;
			}

			if (remainingQuantity > 0) {
				console.warn(
					`Could not fully replenish ${drugInfo.drug_name} for patient ${drugInfo.patient_name} - short by ${remainingQuantity} units`
				);
			}

			// Update bill total
			await exec(
				`UPDATE Bill 
            	 SET total_amount = (
            	     SELECT COALESCE(SUM(quantity * unit_price), 0)
            	     FROM BillDetail 
            	     WHERE bill_id = $1
            	 ),
            	 updated_at = CURRENT_TIMESTAMP
            	 WHERE bill_id = $1`,
				[drugInfo.bill_id]
			);

			console.log(
				`Replenished ${drugInfo.sale_quantity - remainingQuantity
				} units of ${drugInfo.drug_name} for patient ${drugInfo.patient_name
				}`
			);

		} catch (error) {
			console.error(
				`Error replenishing drug ${drugInfo.drug_name} for patient ${drugInfo.patient_id}:`,
				error
			);
			throw error;
		}
	}
	private async addServiceDrugsForRenewal(
		patientId: number,
		serviceId: number,
		billId: number,
		number_of_periods: number = 1
	) : Promise<void> {
		try {
			return await withTransaction(async (client) =>
				this.addServiceDrugsForRenewalTx(patientId, serviceId, billId, number_of_periods, executorFromClient(client))
			);
		} catch {
			// Error already logged in addServiceDrugsForRenewalTx; swallow to preserve pre-migration behavior
		}
	}
	private async addServiceDrugsForRenewalTx(
		patientId: number,
		serviceId: number,
		billId: number,
		number_of_periods: number = 1
	, exec: QueryExecutor) : Promise<void> {
		try {

			// Get drugs associated with this service
			const serviceDrugsSql = `
                SELECT sd.drug_id, dc.sale_quantity
                FROM ServiceDrug sd
                JOIN DrugCard dc ON sd.drug_id = dc.drug_id
                WHERE sd.service_id = $1;
            `;
			const serviceDrugsResult = await exec(serviceDrugsSql, [
				serviceId
			]);

			const currentAdmission = await PatientModel.getCurrentAdmission(
				patientId
			, exec);

			for (const drugInfo of serviceDrugsResult.rows) {
				await this.dispenseDrugForServiceTx(
					patientId,
					drugInfo.drug_id,
					drugInfo.sale_quantity * number_of_periods,
					currentAdmission!.patient_history_id,
					billId
				, exec);
			}

		} catch (error) {
			console.error(
				`Error adding service drugs for renewal - Service ${serviceId}, Patient ${patientId}:`,
				error
			);
			throw error;
		}
	}
	private async dispenseDrugForService(
		patientId: number,
		drugId: number,
		quantity: number,
		patient_history_id: number,
		billId: number
	) : Promise<void> {
		try {
			return await withTransaction(async (client) =>
				this.dispenseDrugForServiceTx(patientId, drugId, quantity, patient_history_id, billId, executorFromClient(client))
			);
		} catch {
			// Error already logged in dispenseDrugForServiceTx; swallow to preserve pre-migration behavior
		}
	}
	private async dispenseDrugForServiceTx(
		patientId: number,
		drugId: number,
		quantity: number,
		patient_history_id: number,
		billId: number
	, exec: QueryExecutor) : Promise<void> {
		try {

			// Check if there is available drug usage for that drug
			const availableDrugUsagesSql = `
				SELECT du.drug_id, du.remaining_quantity
				FROM DrugUsage du
				WHERE du.patient_id = $1 AND du.drug_id = $2
				AND du.remaining_quantity > 0
				ORDER BY du.last_administered ASC;
			`;
			const availableDrugUsagesResult = await exec(
				availableDrugUsagesSql,
				[patientId, drugId]
			);

			// skip if there is available drug usage
			if (availableDrugUsagesResult.rows.length !== 0) return;

			// Get system user ID
			const systemUserId = await this.getSystemUserId(exec);
			// Get available shipments (FIFO - First to expire, first out)
			const availableShipmentsSql = `
                SELECT ds.*, sp.price
                FROM DrugShipment ds
                JOIN ShipmentPrice sp ON ds.shipment_id = sp.shipment_id
                JOIN PriceList pl ON sp.pricelist_id = pl.pricelist_id
                WHERE ds.drug_id = $1 AND ds.quantity > 0 AND pl.is_default = true
                ORDER BY ds.expiry_date ASC;
            `;
			const shipmentsResult = await exec(availableShipmentsSql, [
				drugId
			]);

			if (shipmentsResult.rows.length === 0) {
				console.warn(`No available shipments for drug ID: ${drugId}`);
				return;
			}

			let remainingQuantity = quantity;

			for (const shipment of shipmentsResult.rows) {
				if (remainingQuantity <= 0) break;

				const quantityToTake = Math.min(
					remainingQuantity,
					shipment.quantity
				);

				// Create drug transaction
				const transactionSql = `
                    INSERT INTO DrugTransaction (
                        shipment_id, transaction_type, quantity, price, created_by_user_id, patient_id
                    ) VALUES ($1, 'patient', $2, $3, $4, $5)
                    RETURNING transaction_id;
                `;
				const transactionResult = await exec(transactionSql, [
					shipment.shipment_id,
					quantityToTake,
					shipment.price,
					systemUserId,
					patientId
				]);

				// Update shipment quantity
				await exec(
					"UPDATE DrugShipment SET quantity = quantity - $1 WHERE shipment_id = $2",
					[quantityToTake, shipment.shipment_id]
				);

				// Create drug usage record
				await exec(
					`INSERT INTO DrugUsage (
                        patient_id, drug_id, transaction_id, patient_history_id, remaining_quantity
                    ) VALUES ($1, $2, $3, $4, $5)`,
					[
						patientId,
						drugId,
						transactionResult.rows[0].transaction_id,
						patient_history_id,
						quantityToTake
					]
				);

				// Add to bill details
				await exec(
					`INSERT INTO BillDetail (
                        bill_id, drug_shipment_id, quantity, unit_price, 
                        charge_type, sale_type, generated_at
                    ) VALUES ($1, $2, $3, $4, 'drug', 'admitted', CURRENT_TIMESTAMP)`,
					[
						billId,
						shipment.shipment_id,
						quantityToTake,
						shipment.price
					]
				);

				remainingQuantity -= quantityToTake;
			}

			if (remainingQuantity > 0) {
				console.warn(
					`Could not fully dispense drug ID: ${drugId} for service renewal - short by ${remainingQuantity} units`
				);
			}

		} catch (error) {
			console.error(
				`Error dispensing drug ${drugId} for service renewal:`,
				error
			);
			throw error;
		}
	}
	private async getSystemUserId(exec: QueryExecutor = query): Promise<number> {
		//get system user ID
		const userSql = `
				SELECT user_id
				FROM "User"
				WHERE username = 'system';
			`;
		const userResult = await exec(userSql);
		const systemUserId = userResult.rows[0].user_id;

		return systemUserId;
	}

	// Medical Supply Administration Methods
	async processMedicalSupplyAdministrations(): Promise<void> {
		try {
			console.log("Processing medical supply administrations...");

			// Get medical supplies that need administration
			const pendingSuppliesSql = `
                SELECT 
                    msu.usage_id,
                    msu.patient_id,
                    msu.supply_id,
                    msu.remaining_quantity,
                    msu.last_administered,
                    ms.name as supply_name,
                    ms.frequency,
                    ms.is_obligatory_continuous,
                    ms.sale_quantity,
                    ph.bill_id,
                    p.name as patient_name,
                    COALESCE(
                        msu.last_administered + ms.frequency::interval,
                        CURRENT_TIMESTAMP
                    ) as next_administration
                FROM MedicalSupplyUsage msu
                JOIN MedicalSupply ms ON msu.supply_id = ms.supply_id
                JOIN Patient p ON msu.patient_id = p.patient_id
                JOIN PatientHistory ph ON p.patient_id = ph.patient_id 
                    AND ph.discharge_time IS NULL
					AND msu.patient_history_id = ph.patient_history_id
                WHERE 
                    msu.remaining_quantity > 0
                    AND p.is_active = true
                    AND ms.frequency IS NOT NULL
                    AND (
                        msu.last_administered IS NULL
                        OR CURRENT_TIMESTAMP >= msu.last_administered + ms.frequency::interval
                    );
            `;

			const pendingSupplies = await query(pendingSuppliesSql);

			for (const supplyUsage of pendingSupplies.rows) {
				await this.administerMedicalSupply(supplyUsage);
			}

			// Check for medical supplies that need replenishment
			await this.checkMedicalSupplyReplenishment();

			console.log(
				`Processed ${pendingSupplies.rows.length} medical supply administrations`
			);
		} catch (error) {
			console.error("Error processing medical supply administrations:", error);
		}
	}

	private async administerMedicalSupply(supplyUsage: any) : Promise<void> {
		try {
			return await withTransaction(async (client) =>
				this.administerMedicalSupplyTx(supplyUsage, executorFromClient(client))
			);
		} catch {
			// Error already logged in administerMedicalSupplyTx; swallow to preserve pre-migration behavior
		}
	}
	private async administerMedicalSupplyTx(supplyUsage: any, exec: QueryExecutor) : Promise<void> {
		try {

			// Update last administered time and reduce remaining quantity by 1
			await exec(
				`UPDATE MedicalSupplyUsage 
                 SET last_administered = CURRENT_TIMESTAMP,
                     remaining_quantity = remaining_quantity - 1
                 WHERE usage_id = $1`,
				[supplyUsage.usage_id]
			);

			console.log(
				`Administered ${supplyUsage.supply_name} to patient ${supplyUsage.patient_name}`
			);

		} catch (error) {
			console.error(
				`Error administering medical supply ${supplyUsage.supply_name} to patient ${supplyUsage.patient_id}:`,
				error
			);
			throw error;
		}
	}
	private async checkMedicalSupplyReplenishment(): Promise<void> {
		try {
			// Get medical supplies that need replenishment (remaining quantity <= 0 and patient still active)
			const replenishmentSql = `
                SELECT DISTINCT ON (msu.patient_id, msu.supply_id)
                    msu.usage_id,
                    msu.patient_id,
                    msu.supply_id,
                    msu.remaining_quantity,
                    ms.name as supply_name,
                    ms.sale_quantity,
                    ms.is_obligatory_continuous,
                    ph.bill_id,
                    p.name as patient_name
                FROM MedicalSupplyUsage msu
                JOIN MedicalSupply ms ON msu.supply_id = ms.supply_id
                JOIN Patient p ON msu.patient_id = p.patient_id
                JOIN PatientHistory ph ON p.patient_id = ph.patient_id 
                    AND ph.discharge_time IS NULL
					AND msu.patient_history_id = ph.patient_history_id
                WHERE 
                    msu.remaining_quantity <= 0
                    AND p.is_active = true
                    AND ms.is_obligatory_continuous = true
					AND NOT EXISTS (
				        SELECT 1 
				        FROM MedicalSupplyUsage msu2 
				        WHERE msu2.patient_history_id = msu.patient_history_id 
				            AND msu2.supply_id = msu.supply_id 
				            AND msu2.remaining_quantity > 0
				    )
                ORDER BY msu.patient_id, msu.supply_id, msu.usage_id DESC;
            `;

			const replenishmentSupplies = await query(replenishmentSql);

			for (const supplyInfo of replenishmentSupplies.rows) {
				await this.replenishMedicalSupply(supplyInfo);
			}

			if (replenishmentSupplies.rows.length > 0) {
				console.log(
					`Replenished ${replenishmentSupplies.rows.length} medical supplies`
				);
			}
		} catch (error) {
			console.error("Error checking medical supply replenishment:", error);
		}
	}

	private async replenishMedicalSupply(supplyInfo: any) : Promise<void> {
		try {
			return await withTransaction(async (client) =>
				this.replenishMedicalSupplyTx(supplyInfo, executorFromClient(client))
			);
		} catch {
			// Error already logged in replenishMedicalSupplyTx; swallow to preserve pre-migration behavior
		}
	}
	private async replenishMedicalSupplyTx(supplyInfo: any, exec: QueryExecutor) : Promise<void> {
		try {

			// Get system user ID
			const systemUserId = await this.getSystemUserId(exec);
			if (!systemUserId) {
				throw new Error("System user not found");
			}

			// Get available shipments (FIFO - First to expire, first out)
			const availableShipmentsSql = `
        	    SELECT mss.*, mssp.price
        	    FROM MedicalSupplyShipment mss
        	    JOIN MedicalSupplyShipmentPrice mssp ON mss.shipment_id = mssp.shipment_id
        	    JOIN PriceList pl ON mssp.pricelist_id = pl.pricelist_id
        	    WHERE mss.supply_id = $1 AND mss.quantity > 0 AND pl.is_default = true
        	    ORDER BY mss.expiry_date ASC NULLS LAST;
        	`;
			const shipmentsResult = await exec(availableShipmentsSql, [
				supplyInfo.supply_id
			]);

			if (shipmentsResult.rows.length === 0) {
				console.warn(
					`No available shipments for medical supply ${supplyInfo.supply_name} - patient ${supplyInfo.patient_id}`
				);
				return;
			}

			let remainingQuantity = supplyInfo.sale_quantity;

			for (const shipment of shipmentsResult.rows) {
				if (remainingQuantity <= 0) break;

				const quantityToDispense = Math.min(
					remainingQuantity,
					shipment.quantity
				);

				// Create medical supply transaction
				const transactionSql = `
            	    INSERT INTO MedicalSupplyTransaction (
            	        shipment_id, transaction_type, quantity, price, created_by_user_id
            	    ) VALUES ($1, 'patient', $2, $3, $4)
            	    RETURNING transaction_id;
				`;
				const transactionResult = await exec(transactionSql, [
					shipment.shipment_id,
					quantityToDispense,
					shipment.price,
					systemUserId
				]);

				// Update shipment quantity
				await exec(
					"UPDATE MedicalSupplyShipment SET quantity = quantity - $1 WHERE shipment_id = $2",
					[quantityToDispense, shipment.shipment_id]
				);

				const currentAdmission = await PatientModel.getCurrentAdmission(
					supplyInfo.patient_id
				, exec);

				// Create new medical supply usage record
				await exec(
					`INSERT INTO MedicalSupplyUsage (
						patient_id, supply_id, transaction_id, patient_history_id, remaining_quantity, last_administered
					) VALUES ($1, $2, $3, $4, $5, CURRENT_TIMESTAMP)`,
					[
						supplyInfo.patient_id,
						supplyInfo.supply_id,
						transactionResult.rows[0].transaction_id,
						currentAdmission!.patient_history_id,
						quantityToDispense
					]
				);

				// Add to bill details
				await exec(
					`INSERT INTO BillDetail (
                	    bill_id, medical_supply_shipment_id, quantity, unit_price, 
                	    charge_type, sale_type, generated_at
                	) VALUES ($1, $2, $3, $4, 'supply', 'admitted', CURRENT_TIMESTAMP)`,
					[
						supplyInfo.bill_id,
						shipment.shipment_id,
						quantityToDispense,
						shipment.price
					]
				);

				remainingQuantity -= quantityToDispense;
			}

			if (remainingQuantity > 0) {
				console.warn(
					`Could not fully replenish ${supplyInfo.supply_name} for patient ${supplyInfo.patient_name} - short by ${remainingQuantity} units`
				);
			}

			// Update bill total
			await exec(
				`UPDATE Bill 
            	 SET total_amount = (
            	     SELECT COALESCE(SUM(quantity * unit_price), 0)
            	     FROM BillDetail 
            	     WHERE bill_id = $1
            	 ),
            	 updated_at = CURRENT_TIMESTAMP
            	 WHERE bill_id = $1`,
				[supplyInfo.bill_id]
			);

			console.log(
				`Replenished ${supplyInfo.sale_quantity - remainingQuantity
				} units of ${supplyInfo.supply_name} for patient ${supplyInfo.patient_name
				}`
			);

		} catch (error) {
			console.error(
				`Error replenishing medical supply ${supplyInfo.supply_name} for patient ${supplyInfo.patient_id}:`,
				error
			);
			throw error;
		}
	}

}

export default new PatientAutoRenewalCron();
