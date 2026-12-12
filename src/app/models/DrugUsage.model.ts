// src/app/models/DrugUsage.model.ts
import { query, withTransaction, executorFromClient, type QueryExecutor } from "./database/connection.js";
import {
	DrugUsageWithDetails,
	CreateDrugUsageDTO,
	UpdateDrugUsageDTO,
	PendingAdministration,
	AvailableShipment,
	DrugUsageHistory,
	DrugCard
} from "../utils/types/drugs.js";
import { Patient } from "../utils/types/patients.js";

export class DrugUsageModel {
	async getAllDrugUsages(): Promise<DrugUsageWithDetails[]> {
		try {
			const sql = `
                SELECT 
                    du.*,
                    dc.name as drug_name,
                    p.name as patient_name,
                    dc.unit_conversion,
                    dc.frequency,
                    dc.is_obligatory_continuous
                FROM DrugUsage du
                JOIN DrugCard dc ON du.drug_id = dc.drug_id
                JOIN Patient p ON du.patient_id = p.patient_id
                ORDER BY p.name, dc.name;
            `;
			const result = await query(sql);
			return result.rows;
		} catch (error) {
			throw error;
		}
	}

	async getDrugUsageById(
		usageId: number,
		exec: QueryExecutor = query
	): Promise<DrugUsageWithDetails | null> {
		try {
			const sql = `
                SELECT 
                    du.*,
                    dc.name as drug_name,
                    p.name as patient_name,
                    dc.unit_conversion,
                    dc.frequency,
                    dc.is_obligatory_continuous
                FROM DrugUsage du
                JOIN DrugCard dc ON du.drug_id = dc.drug_id
                JOIN Patient p ON du.patient_id = p.patient_id
                WHERE du.usage_id = $1;
            `;
			const result = await exec(sql, [usageId]);
			return result.rows[0] || null;
		} catch (error) {
			throw error;
		}
	}

	async createDrugUsage(
		data: CreateDrugUsageDTO,
		userId: number
	): Promise<DrugUsageWithDetails> {
		return withTransaction(async (client) =>
			this.createDrugUsageTx(data, userId, executorFromClient(client))
		);
	}

	private async createDrugUsageTx(
		data: CreateDrugUsageDTO,
		userId: number,
		exec: QueryExecutor
	): Promise<DrugUsageWithDetails> {

		// Get drug details to validate and convert quantity
		const drugResult = await exec(
			`
                SELECT unit_conversion, frequency, is_obligatory_continuous
                FROM DrugCard
                WHERE drug_id = $1
            `,
			[data.drug_id]
		);

		if (drugResult.rows.length === 0) {
			throw new Error("Drug not found");
		}

		// Verify patient exists
		const patientResult = await exec(
			"SELECT patient_id FROM Patient WHERE patient_id = $1",
			[data.patient_id]
		);

		if (patientResult.rows.length === 0) {
			throw new Error("Patient not found");
		}

		// Verify shipment exists and belongs to the correct drug
		const shipmentResult = await exec(
			`
			SELECT shipment_id, quantity
			FROM DrugShipment
			WHERE shipment_id = $1 AND drug_id = $2
		`,
			[data.shipment_id, data.drug_id]
		);

		if (shipmentResult.rows.length === 0) {
			throw new Error("Invalid shipment for this drug");
		}

		// Check if sufficient quantity available in specified shipment
		if (data.quantity > shipmentResult.rows[0].quantity) {
			throw new Error("Insufficient quantity in selected shipment");
		}

		// Update shipment quantity
		await exec(
			`
            	UPDATE DrugShipment
            	SET quantity = quantity - $1
            	WHERE shipment_id = $2;
        	`,
			[data.quantity, data.shipment_id]
		);

		// Create transaction for the drug usage
		const transactionResult = await exec(
			`
                INSERT INTO DrugTransaction (
                    shipment_id, transaction_type, quantity,
                    price, created_by_user_id, patient_id
                )
                VALUES ($1, 'patient', $2, $3, $4, $5)
                RETURNING transaction_id;
            `,
			[
				shipmentResult.rows[0].shipment_id,
				data.quantity,
				data.price,
				userId,
				data.patient_id
			]
		);

		// Create drug usage record
		const usageSql = `
                INSERT INTO DrugUsage (
                    patient_id, drug_id, transaction_id, patient_history_id,
                    remaining_quantity, last_administered
                )
                VALUES ($1, $2, $3, $4, $5, null)
                RETURNING *;
            `;

		const usageResult = await exec(usageSql, [
			data.patient_id,
			data.drug_id,
			transactionResult.rows[0].transaction_id,
			data.patient_history_id,
			data.quantity
		]);

		// Get full usage details
		const usage = await this.getDrugUsageById(
			usageResult.rows[0].usage_id
		, exec);

		return usage!;
	}
	async updateDrugUsage(
		data: UpdateDrugUsageDTO
	): Promise<DrugUsageWithDetails> {
		return withTransaction(async (client) =>
			this.updateDrugUsageTx(data, executorFromClient(client))
		);
	}

	private async updateDrugUsageTx(
		data: UpdateDrugUsageDTO,
		exec: QueryExecutor
	): Promise<DrugUsageWithDetails> {

		// Check if usage exists
		const existingUsage = await this.getDrugUsageById(data.usage_id, exec);
		if (!existingUsage) {
			throw new Error("Drug usage not found");
		}

		const updates: string[] = [];
		const values: unknown[] = [];
		let paramCount = 1;

		if (data.remaining_quantity !== undefined) {
			if (data.remaining_quantity < 0) {
				throw new Error("Remaining quantity cannot be negative");
			}
			updates.push(`remaining_quantity = $${paramCount}`);
			values.push(data.remaining_quantity);
			paramCount++;
		}

		if (data.last_administered !== undefined) {
			updates.push(`last_administered = $${paramCount}`);
			values.push(data.last_administered);
			paramCount++;
		}

		if (updates.length === 0) {
			return existingUsage;
		}

		values.push(data.usage_id);
		const sql = `
                UPDATE DrugUsage
                SET ${updates.join(", ")}
                WHERE usage_id = $${paramCount}
                RETURNING *;
            `;

		await exec(sql, values);

		// Get updated usage with full details
		const updatedUsage = await this.getDrugUsageById(data.usage_id, exec);

		return updatedUsage!;
	}
	async getPendingAdministrations(): Promise<
		Array<PendingAdministration & DrugCard & Patient>
	> {
		try {
			const sql = `
                SELECT 
                    du.usage_id,
                    du.patient_id,
                    p.name as patient_name,
                    du.drug_id,
                    dc.name as drug_name,
					du.remaining_quantity,
                    dc.frequency,
                    du.last_administered,
                    dc.unit_conversion,
                    COALESCE(
                        du.last_administered + (dc.frequency::interval),
                        CURRENT_TIMESTAMP
                    ) as next_administration
                FROM DrugUsage du
                JOIN DrugCard dc ON du.drug_id = dc.drug_id
                JOIN Patient p ON du.patient_id = p.patient_id
                WHERE 
                    du.remaining_quantity > 0
                    AND dc.is_obligatory_continuous = true
                    AND (
                        du.last_administered IS NULL
                        OR CURRENT_TIMESTAMP >= du.last_administered + (dc.frequency::interval)
                    )
                ORDER BY next_administration ASC;
            `;
			const result = await query(sql);
			return result.rows;
		} catch (error) {
			throw error;
		}
	}

	async getDrugUsageHistory(
		patientId?: number,
		drugId?: number
	): Promise<DrugUsageHistory[]> {
		try {
			const conditions: string[] = [];
			const values: unknown[] = [];
			let paramCount = 1;

			if (patientId !== undefined) {
				conditions.push(`du.patient_id = $${paramCount}`);
				values.push(patientId);
				paramCount++;
			}

			if (drugId !== undefined) {
				conditions.push(`du.drug_id = $${paramCount}`);
				values.push(drugId);
				paramCount++;
			}

			const whereClause =
				conditions.length > 0
					? `WHERE ${conditions.join(" AND ")}`
					: "";

			const sql = `
                SELECT 
                    du.usage_id,
                    du.patient_id,
                    p.name as patient_name,
                    du.drug_id,
                    dc.name as drug_name,
                    du.transaction_id,
                    dt.quantity as initial_quantity,
                    du.remaining_quantity,
                    dc.unit_conversion,
                    dt.timestamp as start_date,
                    du.last_administered,
                    du.remaining_quantity > 0 as is_active
                FROM DrugUsage du
                JOIN DrugCard dc ON du.drug_id = dc.drug_id
                JOIN Patient p ON du.patient_id = p.patient_id
                JOIN DrugTransaction dt ON du.transaction_id = dt.transaction_id
                ${whereClause}
                ORDER BY dt.timestamp DESC;
            `;

			const result = await query(sql, values);
			return result.rows;
		} catch (error) {
			throw error;
		}
	}

	async getAvailableShipments(drugId: number): Promise<AvailableShipment[]> {
		try {
			const sql = `
            SELECT 
                ds.shipment_id,
                w.name as warehouse_name,
                ds.quantity,
                ds.quantity / (dc.unit_conversion->>'ratio')::integer as quantity_in_larger_unit,
                ds.buy_price, (
					SELECT json_agg(t)
					FROM (
						SELECT DISTINCT pl.name as pricelist_name, sp.pricelist_id, sp.price, sp.requires_prepayment, sp.prepayment_type, sp.prepayment_amount
						FROM ShipmentPrice sp
						LEFT JOIN Pricelist pl ON sp.pricelist_id = pl.pricelist_id
						WHERE sp.shipment_id = ds.shipment_id
					) t
				) as prices,
                ds.expiry_date,
                dc.unit_conversion
            FROM DrugShipment ds
            JOIN Warehouse w ON ds.warehouse_id = w.warehouse_id
            JOIN DrugCard dc ON ds.drug_id = dc.drug_id
            WHERE 
                ds.drug_id = $1
                AND ds.quantity > 0
            ORDER BY ds.expiry_date ASC;
        `;
			const result = await query(sql, [drugId]);
			return result.rows;
		} catch (error) {
			throw error;
		}
	}
}

export default new DrugUsageModel();
