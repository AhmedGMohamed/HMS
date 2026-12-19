// src/app/models/DrugShipment.model.ts
import { query, withTransaction, executorFromClient, type QueryExecutor } from "./database/connection.js";
import {
	CreateDrugShipmentDTO,
	UpdateDrugShipmentDTO,
	ShipmentWithDrugInfo,
	ShipmentStock,
	ShipmentPrice,
	Warehouse
} from "../utils/types/drugs.js";

export class DrugShipmentModel {
	async getAllShipments(): Promise<
		Array<ShipmentWithDrugInfo & { prices: ShipmentPrice[] }>
	> {
		try {
			const sql = `
                SELECT 
                    ds.*,
                    dc.name as drug_name,
                    w.name as warehouse_name,
                    dc.unit_conversion, (
					SELECT json_agg(t)
					FROM (
						SELECT DISTINCT sp.pricelist_id, sp.price, sp.requires_prepayment, sp.prepayment_type, sp.prepayment_amount
						FROM ShipmentPrice sp
						WHERE sp.shipment_id = ds.shipment_id
					) t
				) as prices 
                FROM DrugShipment ds
                JOIN DrugCard dc ON ds.drug_id = dc.drug_id
                JOIN Warehouse w ON ds.warehouse_id = w.warehouse_id
                ORDER BY ds.received_date DESC;
            `;
			const result = await query(sql);
			return result.rows;
		} catch (error) {
			throw error;
		}
	}

	async getShipmentById(
		shipmentId: number,
		exec: QueryExecutor = query
	): Promise<(ShipmentWithDrugInfo & { prices: ShipmentPrice[] }) | null> {
		try {
			const sql = `
                SELECT 
                    ds.*,
                    dc.name as drug_name,
                    w.name as warehouse_name,
                    dc.unit_conversion, (
					SELECT json_agg(t)
					FROM (
						SELECT DISTINCT pl.name as pricelist_name, sp.pricelist_id, sp.price, sp.requires_prepayment, sp.prepayment_type, sp.prepayment_amount
						FROM ShipmentPrice sp
						LEFT JOIN Pricelist pl ON sp.pricelist_id = pl.pricelist_id
						WHERE sp.shipment_id = ds.shipment_id
						ORDER BY sp.pricelist_id
					) t
				) as prices
                FROM DrugShipment ds
                JOIN DrugCard dc ON ds.drug_id = dc.drug_id
                JOIN Warehouse w ON ds.warehouse_id = w.warehouse_id
                WHERE ds.shipment_id = $1;
            `;
			const result = await exec(sql, [shipmentId]);
			return result.rows[0] || null;
		} catch (error) {
			throw error;
		}
	}

	async createShipment(
		data: CreateDrugShipmentDTO,
		userId: number
	): Promise<ShipmentWithDrugInfo & { prices: ShipmentPrice[] }> {
		return withTransaction(async (client) =>
			this.createShipmentTx(data, userId, executorFromClient(client))
		);
	}

	private async createShipmentTx(
		data: CreateDrugShipmentDTO,
		userId: number,
		exec: QueryExecutor
	): Promise<ShipmentWithDrugInfo & { prices: ShipmentPrice[] }> {

		// Get drug details to validate and convert quantity
		const drugResult = await exec(
			"SELECT unit_conversion FROM DrugCard WHERE drug_id = $1",
			[data.drug_id]
		);

		if (drugResult.rows.length === 0) {
			throw new Error("Drug not found");
		}

		// Verify warehouse exists
		const warehouseResult = await exec(
			"SELECT warehouse_id FROM Warehouse WHERE warehouse_id = $1",
			[data.warehouse_id]
		);

		if (warehouseResult.rows.length === 0) {
			throw new Error("Warehouse not found");
		}

		const sql = `
                INSERT INTO DrugShipment (
                    drug_id, warehouse_id, buy_quantity,
				quantity, buy_price, expiry_date,
                    received_date, created_by_user_id
                )
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                RETURNING *;
            `;

		const values = [
			data.drug_id,
			data.warehouse_id,
			data.quantity,
			data.quantity,
			data.buy_price,
			new Date(data.expiry_date),
			data.received_date ? new Date(data.received_date) : new Date(),
			userId
		];

		const result = await exec(sql, values);
		const shipment = result.rows[0];

		// Get full shipment info
		const fullShipment = await this.getShipmentById(
			shipment.shipment_id
		, exec);

		if (data.prices) {
			for (const price of data.prices) {
				await exec(
					"INSERT INTO ShipmentPrice (pricelist_id, shipment_id, price, requires_prepayment, prepayment_type, prepayment_amount) VALUES ($1, $2, $3, $4, $5, $6)",
					[
						price.pricelist_id,
						fullShipment!.shipment_id,
						price.price,
						price.requires_prepayment,
						price.prepayment_type,
						price.prepayment_amount
					]
				);
			}
		}

		return fullShipment!;
	}
	async updateShipment(
		data: UpdateDrugShipmentDTO
	): Promise<ShipmentWithDrugInfo & { prices: ShipmentPrice[] }> {
		return withTransaction(async (client) =>
			this.updateShipmentTx(data, executorFromClient(client))
		);
	}

	private async updateShipmentTx(
		data: UpdateDrugShipmentDTO,
		exec: QueryExecutor
	): Promise<ShipmentWithDrugInfo & { prices: ShipmentPrice[] }> {

		// Check if shipment exists and get current drug info
		const currentShipment = await this.getShipmentById(
			data.shipment_id
		, exec);
		if (!currentShipment) {
			throw new Error("Shipment not found");
		}

		// Verify warehouse if changing
		if (data.warehouse_id) {
			const warehouseResult = await exec(
				"SELECT warehouse_id FROM Warehouse WHERE warehouse_id = $1",
				[data.warehouse_id]
			);

			if (warehouseResult.rows.length === 0) {
				throw new Error("Warehouse not found");
			}
		}

		const updates: string[] = [];
		const values: unknown[] = [];
		let paramCount = 1;

		if (data.warehouse_id !== undefined) {
			updates.push(`warehouse_id = $${paramCount}`);
			values.push(data.warehouse_id);
			paramCount++;
		}

		if (data.quantity !== undefined) {
			updates.push(`quantity = $${paramCount}`);
			values.push(data.quantity);
			paramCount++;
		}

		if (data.buy_price !== undefined) {
			updates.push(`buy_price = $${paramCount}`);
			values.push(data.buy_price);
			paramCount++;
		}

		if (data.expiry_date !== undefined) {
			updates.push(`expiry_date = $${paramCount}`);
			values.push(new Date(data.expiry_date));
			paramCount++;
		}

		if (updates.length > 0) {
			values.push(data.shipment_id);
			const sql = `
                UPDATE DrugShipment
                SET ${updates.join(", ")}
                WHERE shipment_id = $${paramCount}
                RETURNING *;
            `;

			await exec(sql, values);
		}

		if (data.prices !== undefined && data.prices.length > 0) {
			// Insert all new prices using UPSERT
			for (const price of data.prices) {
				// Validate price data
				if (!price.pricelist_id || price.price === undefined) {
					throw new Error(
						"Invalid price data: pricelist_id and price are required"
					);
				}

				// Validate prepayment data if required
				if (price.requires_prepayment) {
					if (
						!price.prepayment_type ||
						price.prepayment_amount === undefined
					) {
						throw new Error(
							"Invalid prepayment data: prepayment_type and prepayment_amount are required when prepayment is required"
						);
					}

					// Validate percentage values
					if (
						price.prepayment_type === "percentage" &&
						(price.prepayment_amount < 0 ||
							price.prepayment_amount > 100)
					) {
						throw new Error(
							"Prepayment percentage must be between 0 and 100"
						);
					}

					// Validate fixed amount values
					if (
						price.prepayment_type === "fixed" &&
						price.prepayment_amount < 0
					) {
						throw new Error(
							"Prepayment amount must be greater than or equal to 0"
						);
					}
				}

				// Insert or Update the price
				// Insert or Update the price
				// First remove any existing price for this pricelist
				await exec(
					"DELETE FROM ShipmentPrice WHERE shipment_id = $1 AND pricelist_id = $2",
					[data.shipment_id, price.pricelist_id]
				);

				// Then insert the new price
				await exec(
					`INSERT INTO ShipmentPrice
					 (shipment_id, pricelist_id, price, requires_prepayment, prepayment_type, prepayment_amount)
					 VALUES ($1, $2, $3, $4, $5, $6)`,
					[
						data.shipment_id,
						price.pricelist_id,
						price.price,
						price.requires_prepayment || false,
						price.requires_prepayment
							? price.prepayment_type
							: null,
						price.requires_prepayment
							? price.prepayment_amount
							: null
					]
				);
			}
		}

		// Get updated shipment with full info
		const updatedShipment = await this.getShipmentById(
			data.shipment_id
		, exec);

		return updatedShipment!;
	}
	async deleteShipment(shipmentId: number): Promise<void> {
		return withTransaction(async (client) =>
			this.deleteShipmentTx(shipmentId, executorFromClient(client))
		);
	}

	private async deleteShipmentTx(
		shipmentId: number,
		exec: QueryExecutor
	): Promise<void> {

		// Check if shipment exists
		const shipment = await this.getShipmentById(shipmentId, exec);
		if (!shipment) {
			throw new Error("Shipment not found");
		}

		// Check if shipment has any transactions
		const transactions = await exec(
			"SELECT transaction_id FROM DrugTransaction WHERE shipment_id = $1",
			[shipmentId]
		);

		if (transactions.rows.length > 0) {
			throw new Error(
				"Cannot delete shipment with existing transactions"
			);
		}

		// Delete shipment
		await exec("DELETE FROM DrugShipment WHERE shipment_id = $1", [
			shipmentId
		]);

		await exec("DELETE FROM ShipmentPrice WHERE shipment_id = $1", [
			shipmentId
		]);

	}
	async getShipmentsByDrug(
		drugId: number
	): Promise<Array<ShipmentStock & { prices: ShipmentPrice[] }>> {
		try {
			const sql = `
                SELECT 
                    ds.*,
                    dc.name as drug_name,
                    w.name as warehouse_name,
                    dc.unit_conversion,
					ds.quantity,
                    ds.quantity / (dc.unit_conversion->>'ratio')::double precision as quantity_in_larger_unit, (
					SELECT json_agg(t)
					FROM (
						SELECT DISTINCT sp.pricelist_id, sp.price, sp.requires_prepayment, sp.prepayment_type, sp.prepayment_amount
						FROM ShipmentPrice sp
						WHERE sp.shipment_id = ds.shipment_id
						AND sp.price IS NOT NULL
					) t
				) as prices
                FROM DrugShipment ds
                JOIN DrugCard dc ON ds.drug_id = dc.drug_id
                JOIN Warehouse w ON ds.warehouse_id = w.warehouse_id
                WHERE ds.drug_id = $1 AND ds.quantity > 0
				AND EXISTS (
			    	SELECT 1 FROM ShipmentPrice sp 
      				WHERE sp.shipment_id = ds.shipment_id AND sp.price IS NOT NULL
			  	)
                ORDER BY ds.expiry_date ASC;
            `;
			const result = await query(sql, [drugId]);
			return result.rows;
		} catch (error) {
			throw error;
		}
	}

	async getShipmentsByWarehouse(
		warehouseId: number
	): Promise<Array<ShipmentStock & { prices: ShipmentPrice[] }>> {
		try {
			const sql = `
                SELECT 
                    ds.*,
                    dc.name as drug_name,
                    w.name as warehouse_name,
                    dc.unit_conversion,
					ds.quantity,
                    ds.quantity / (dc.unit_conversion->>'ratio')::integer as quantity_in_larger_unit, (
					SELECT json_agg(t)
					FROM (
						SELECT DISTINCT sp.pricelist_id, sp.price, sp.requires_prepayment, sp.prepayment_type, sp.prepayment_amount
						FROM ShipmentPrice sp
						WHERE sp.shipment_id = ds.shipment_id
					) t
				) as prices
                FROM DrugShipment ds
                JOIN DrugCard dc ON ds.drug_id = dc.drug_id
                JOIN Warehouse w ON ds.warehouse_id = w.warehouse_id
                WHERE ds.warehouse_id = $1 AND ds.quantity > 0
                ORDER BY dc.name, ds.expiry_date ASC;
            `;
			const result = await query(sql, [warehouseId]);
			return result.rows;
		} catch (error) {
			throw error;
		}
	}

	async getWarehouses(): Promise<Warehouse[]> {
		try {
			const result = await query("SELECT * FROM Warehouse");
			return result.rows;
		} catch (error) {
			throw error;
		}
	}
}

export default new DrugShipmentModel();
