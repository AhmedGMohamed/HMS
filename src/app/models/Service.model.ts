import {
	query,
	withTransaction,
	executorFromClient,
	type QueryExecutor
} from "./database/connection.js";
import { resolveSortColumn } from "../utils/sortColumns.js";
import {
	Service,
	ServicePrice,
	ServiceDrug,
	ActivePatientService,
	CreateServiceDTO,
	UpdateServiceDTO,
	ServiceSearchResult
} from "../utils/types/services.js";

export type ServiceWithDetails = Service & { prices: ServicePrice[] } & {
	drugs: Array<ServiceDrug & { name: string }>;
};

export interface ServiceListOptions {
	offset?: number;
	limit?: number;
	search?: string;
	serviceType?: "once" | "hourly" | "daily";
	pricelistId?: number;
	drug?: string;
	sort?: "name" | "serviceType";
	dir?: "asc" | "desc";
}

const SERVICE_SORT_COLUMNS = {
	name: "s.name",
	serviceType: "s.service_type"
} as const;

/**
 * Build the shared WHERE clause + parameter list for the list and
 * count queries. Keeping both on the same builder prevents the total
 * from drifting away from the rows when a filter is added.
 */
function buildServiceWhere(options: ServiceListOptions): {
	where: string;
	params: unknown[];
} {
	const clauses: string[] = [];
	const params: unknown[] = [];

	if (options.search) {
		params.push(`%${options.search}%`);
		clauses.push(`s.name ILIKE $${params.length}`);
	}
	if (options.serviceType) {
		params.push(options.serviceType);
		clauses.push(`s.service_type = $${params.length}`);
	}
	if (options.pricelistId != null) {
		params.push(options.pricelistId);
		clauses.push(
			`EXISTS (SELECT 1 FROM ServicePrice sp WHERE sp.service_id = s.service_id AND sp.pricelist_id = $${params.length})`
		);
	}
	if (options.drug) {
		params.push(`%${options.drug}%`);
		clauses.push(
			`EXISTS (SELECT 1 FROM ServiceDrug sd JOIN DrugCard d ON d.drug_id = sd.drug_id WHERE sd.service_id = s.service_id AND d.name ILIKE $${params.length})`
		);
	}

	return {
		where: clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "",
		params
	};
}

export class ServiceModel {
	// Get all services with their prices (paginated / filtered / sorted)
	async getAllServices(
		options: ServiceListOptions = {}
	): Promise<{ rows: ServiceWithDetails[]; total: number }> {
		const { where, params } = buildServiceWhere(options);
		const { column: sortColumn } = resolveSortColumn(
			SERVICE_SORT_COLUMNS,
			options.sort,
			"name"
		);
		const dir = options.dir === "desc" ? "DESC" : "ASC";

		const dataParams = [...params];
		let paginationSql = "";
		if (options.limit != null && options.offset != null) {
			dataParams.push(options.limit, options.offset);
			paginationSql = ` LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`;
		}

		const sql = `
            SELECT s.*, (
				SELECT json_agg(t)
				FROM (
					SELECT DISTINCT sp.pricelist_id, sp.price, sp.requires_prepayment, sp.prepayment_type, sp.prepayment_amount
					FROM ServicePrice sp
					WHERE sp.service_id = s.service_id
				) t
			) as prices,
    		(
        		SELECT json_agg(d)
        		FROM (
            		SELECT sd.*, d.name
            		FROM ServiceDrug sd
					JOIN DrugCard d ON d.drug_id = sd.drug_id
            		WHERE sd.service_id = s.service_id
        		) d
    		) as drugs
			FROM Service s
			${where}
			ORDER BY ${sortColumn} ${dir}, s.service_id ${dir}${paginationSql};
        `;
		const countSql = `SELECT COUNT(*)::int AS total FROM Service s ${where};`;

		const [dataResult, countResult] = await Promise.all([
			query(sql, dataParams),
			query(countSql, params)
		]);

		return {
			rows: dataResult.rows,
			total: Number(countResult.rows[0]?.total ?? 0)
		};
	}

	// Get service by ID with prices
	async getServiceById(
		serviceId: number,
		exec: QueryExecutor = query
	): Promise<
		Service & { prices: ServicePrice[] } & {
			drugs: Array<ServiceDrug & { name: string }>;
		}
	> {
		const serviceSql = `
            SELECT s.*, (
				SELECT json_agg(t)
				FROM (
					SELECT DISTINCT sp.pricelist_id, sp.price, sp.requires_prepayment, sp.prepayment_type, sp.prepayment_amount
					FROM ServicePrice sp
					WHERE sp.service_id = s.service_id
				) t
			) as prices,
    		(
        		SELECT json_agg(d)
        		FROM (
            		SELECT sd.*, d.name
            		FROM ServiceDrug sd
					JOIN DrugCard d ON d.drug_id = sd.drug_id
            		WHERE sd.service_id = s.service_id
        		) d
    		) as drugs
			FROM Service s
			WHERE s.service_id = $1
			GROUP BY s.service_id; 
        `;
		const result = await exec(serviceSql, [serviceId]);
		if (result.rows.length === 0) {
			throw new Error("Service not found");
		}
		return result.rows[0];
	}

	// Create new service with prices
	async createService(serviceData: CreateServiceDTO): Promise<Service> {
		return withTransaction(async (client) =>
			this.createServiceTx(serviceData, executorFromClient(client))
		);
	}

	private async createServiceTx(
		serviceData: CreateServiceDTO,
		exec: QueryExecutor
	): Promise<Service> {
		// Insert service
		const serviceSql = `
                INSERT INTO Service (
                    name, auto_renew,
                    auto_add_on_admission, service_type
                ) VALUES ($1, $2, $3, $4)
                RETURNING *;
            `;
		const serviceResult = await exec(serviceSql, [
			serviceData.name,
			serviceData.auto_renew,
			serviceData.auto_add_on_admission,
			serviceData.service_type
		]);

		const newService = serviceResult.rows[0];

		// Insert prices for each price list
		for (const price of serviceData.prices) {
			const priceSql = `
                    INSERT INTO ServicePrice (
                        service_id, pricelist_id, price,
                        requires_prepayment, prepayment_type, prepayment_amount
                    ) VALUES ($1, $2, $3, $4, $5, $6);
                `;
			await exec(priceSql, [
				newService.service_id,
				price.pricelist_id,
				price.price,
				price.requires_prepayment,
				price.prepayment_type || null,
				price.prepayment_amount || null
			]);
		}

		// Handle drug associations if provided
		if (serviceData.drugs && serviceData.drugs.length > 0) {
			await this.updateServiceDrugsTx(
				newService.service_id,
				serviceData.drugs,
				exec
			);
		}

		return newService;
	}

	// Update service and its prices
	async updateService(
		serviceData: UpdateServiceDTO
	): Promise<Service & { prices: ServicePrice[] }> {
		return withTransaction(async (client) =>
			this.updateServiceTx(serviceData, executorFromClient(client))
		);
	}

	private async updateServiceTx(
		serviceData: UpdateServiceDTO,
		exec: QueryExecutor
	): Promise<Service & { prices: ServicePrice[] }> {
		// Ensure the service exists so a missing id surfaces as 404, not silent success
		const exists = await exec(
			"SELECT 1 FROM Service WHERE service_id = $1;",
			[serviceData.service_id]
		);
		if (exists.rows.length === 0) {
			throw new Error("Service not found");
		}

		// Update service details
		let updateFields: string[] = [];
		let values: unknown[] = [];
		let paramCount = 1;

		if (serviceData.name) {
			updateFields.push(`name = $${paramCount}`);
			values.push(serviceData.name);
			paramCount++;
		}
		if (serviceData.auto_renew !== undefined) {
			updateFields.push(`auto_renew = $${paramCount}`);
			values.push(serviceData.auto_renew);
			paramCount++;
		}
		if (serviceData.auto_add_on_admission !== undefined) {
			updateFields.push(`auto_add_on_admission = $${paramCount}`);
			values.push(serviceData.auto_add_on_admission);
			paramCount++;
		}
		if (serviceData.service_type) {
			updateFields.push(`service_type = $${paramCount}`);
			values.push(serviceData.service_type);
			paramCount++;
		}

		if (updateFields.length > 0) {
			const serviceSql = `
                    UPDATE Service
                    SET ${updateFields.join(", ")}
                    WHERE service_id = $${paramCount}
                    RETURNING *;
                `;
			values.push(serviceData.service_id);
			await exec(serviceSql, values);
		}

		// Update prices if provided
		if (serviceData.prices) {
			for (const price of serviceData.prices) {
				// Use UPSERT to update or insert price without affecting other price lists
				const priceSql = `
                        INSERT INTO ServicePrice (
                            service_id, pricelist_id, price,
                            requires_prepayment, prepayment_type, prepayment_amount
                        ) VALUES ($1, $2, $3, $4, $5, $6)
                        ON CONFLICT (service_id, pricelist_id)
                        DO UPDATE SET
                            price = EXCLUDED.price,
                            requires_prepayment = EXCLUDED.requires_prepayment,
                            prepayment_type = EXCLUDED.prepayment_type,
                            prepayment_amount = EXCLUDED.prepayment_amount;
                    `;
				await exec(priceSql, [
					serviceData.service_id,
					price.pricelist_id,
					price.price,
					price.requires_prepayment,
					price.prepayment_type || null,
					price.prepayment_amount || null
				]);
			}

			// Full-replace: delete any ServicePrice rows not in the submitted
			// set so unchecking a list in the UI actually removes its price.
			// Guarded by `prices` being provided: partial updates (name-only,
			// drugs-only) must preserve existing prices, not crash on
			// `prices.map` of undefined.
			const submittedPricelistIds = serviceData.prices.map(
				(p) => p.pricelist_id
			);
			await exec(
				`DELETE FROM ServicePrice WHERE service_id = $1 AND pricelist_id != ALL($2::int[])`,
				[serviceData.service_id, submittedPricelistIds]
			);
		}

		// Handle drug associations if provided
		if (serviceData.drugs !== undefined) {
			await this.updateServiceDrugsTx(
				serviceData.service_id,
				serviceData.drugs,
				exec
			);
		}

		return this.getServiceById(serviceData.service_id, exec);
	}

	// Delete service and its prices
	async deleteService(serviceId: number): Promise<void> {
		return withTransaction(async (client) =>
			this.deleteServiceTx(serviceId, executorFromClient(client))
		);
	}

	private async deleteServiceTx(serviceId: number, exec: QueryExecutor): Promise<void> {
		// Pre-check references so we can return a friendly 409 instead of a raw FK error
		const refCounts = await exec(
			`SELECT
				(SELECT COUNT(*) FROM ActivePatientService WHERE service_id = $1 AND is_active = true) AS active_services,
				(SELECT COUNT(*) FROM BillDetail WHERE service_id = $1) AS bill_lines;`,
			[serviceId]
		);
		const { active_services, bill_lines } = refCounts.rows[0];
		if (Number(active_services) + Number(bill_lines) > 0) {
			throw new Error(
				`Cannot delete this service: it is used by ${active_services} active patient service(s) and ${bill_lines} bill line(s).`
			);
		}

		// Delete prices first due to foreign key constraint
		await exec("DELETE FROM ServicePrice WHERE service_id = $1", [
			serviceId
		]);

		// Delete service drugs due to foreign key constraint
		await exec("DELETE FROM ServiceDrug WHERE service_id = $1", [
			serviceId
		]);

		// Delete service
		await exec(
			"DELETE FROM Service WHERE service_id = $1 RETURNING *",
			[serviceId]
		);

	}

	async searchServices(searchTerm: string): Promise<ServiceSearchResult[]> {
		const sql = `
            SELECT 
                service_id,
                name,
                service_type
            FROM Service 
            WHERE LOWER(name) LIKE LOWER($1)
            ORDER BY 
                CASE 
                    WHEN LOWER(name) = LOWER($2) THEN 1
                    WHEN LOWER(name) LIKE LOWER($2) || '%' THEN 2
                    ELSE 3
                END,
                name
            LIMIT 10;
        `;
		const result = await query(sql, [`%${searchTerm}%`, searchTerm]);
		return result.rows;
	}

	// Get service suggestions for autocomplete
	async getServiceSuggestions(
		prefix: string
	): Promise<ServiceSearchResult[]> {
		const sql = `
            SELECT 
                service_id,
                name,
                service_type
            FROM Service 
            WHERE LOWER(name) LIKE LOWER($1)
            ORDER BY 
                CASE 
                    WHEN LOWER(name) LIKE LOWER($2) || '%' THEN 1
                    ELSE 2
                END,
                LENGTH(name),
                name
            LIMIT 5;
        `;
		const result = await query(sql, [`${prefix}%`, prefix]);
		return result.rows;
	}

	async getServiceDrugs(serviceId: number): Promise<ServiceDrug[]> {
		const sql = `
            SELECT sd.*, dc.name as drug_name
            FROM ServiceDrug sd
            JOIN DrugCard dc ON sd.drug_id = dc.drug_id
            WHERE sd.service_id = $1;
        `;
		const result = await query(sql, [serviceId]);
		return result.rows;
	}

	async updateServiceDrugs(
		serviceId: number,
		drugIds: number[]
	): Promise<void> {
		return withTransaction(async (client) =>
			this.updateServiceDrugsTx(
				serviceId,
				drugIds,
				executorFromClient(client)
			)
		);
	}

	private async updateServiceDrugsTx(
		serviceId: number,
		drugIds: number[],
		exec: QueryExecutor
	): Promise<void> {
		const params = [serviceId, ...drugIds];
		const deleteSql = `
                DELETE FROM ServiceDrug
                WHERE service_id = $1;
            `;

		await exec(deleteSql, [serviceId]);

		if (drugIds.length > 0) {
			// Create the parameterized query for inserting new associations
			const placeholders: string[] = [];
			drugIds.forEach((_, index) => {
				placeholders.push(`($1, $${index + 2})`);
			});

			const insertSql = `
                INSERT INTO ServiceDrug (service_id, drug_id)
                VALUES ${placeholders.join(",")}
                ON CONFLICT (service_id, drug_id) DO NOTHING;
			`;

			(await exec(insertSql, params)).rows;

		}
	}

	async getActivePatientServices(
		patientId: number
	): Promise<ActivePatientService[]> {
		const sql = `
            SELECT aps.*, s.name as service_name
            FROM ActivePatientService aps
            JOIN Service s ON aps.service_id = s.service_id
            WHERE aps.patient_id = $1 AND aps.is_active = true
            ORDER BY aps.start_date DESC;
        `;
		const result = await query(sql, [patientId]);
		return result.rows;
	}

	async addServiceToPatient(
		patientId: number,
		serviceId: number,
		startDate: Date = new Date()
	): Promise<ActivePatientService> {
		return withTransaction(async (client) =>
			this.addServiceToPatientTx(
				patientId,
				serviceId,
				startDate,
				executorFromClient(client)
			)
		);
	}

	private async addServiceToPatientTx(
		patientId: number,
		serviceId: number,
		startDate: Date,
		exec: QueryExecutor
	): Promise<ActivePatientService> {
		try {
			// Check if service exists
			const serviceResult = await this.getServiceById(serviceId, exec);

			if (!serviceResult) {
				throw new Error("Service not found");
			}

			// Insert new active service
			const sql = `
                INSERT INTO ActivePatientService (
                    patient_id, service_id, start_date, is_active
                ) VALUES ($1, $2, $3, true)
                RETURNING *;
            `;
			const result = await exec(sql, [patientId, serviceId, startDate]);

			// If service has auto-add drugs, handle them here
			//const _serviceDrugs = await this.getServiceDrugs(serviceId);
			//! Note: Drug handling will be implemented when drug functionality is added

			return result.rows[0];
		} catch (error) {
			if (
				error.message === "Service not found" ||
				error.message === "Patient not found"
			) {
				throw error;
			}
			throw new Error("Failed to add service to patient");
		}
	}

	async deactivatePatientService(
		activeServiceId: number,
		endDate: Date = new Date()
	): Promise<ActivePatientService> {
		const sql = `
            UPDATE ActivePatientService
            SET is_active = false, end_date = $2
            WHERE active_service_id = $1
            RETURNING *;
        `;
		const result = await query(sql, [activeServiceId, endDate]);

		if (result.rows.length === 0) {
			throw new Error("Active service not found");
		}

		return result.rows[0];
	}
}

export default new ServiceModel();
