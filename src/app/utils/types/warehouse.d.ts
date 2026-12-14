export interface Warehouse {
	warehouse_id: number;
	name: string;
	location: string;
}

export interface WarehouseWithStats extends Warehouse {
	total_shipments: number;
	total_drugs: number;
	total_stock_value: number;
	/** Medical-supply shipments housed in this warehouse (additive metric). */
	total_medical_supply_shipments: number;
}

export interface CreateWarehouseDTO {
	name: string;
	location: string;
}

export interface UpdateWarehouseDTO {
	warehouse_id: number;
	name?: string;
	location?: string;
}
