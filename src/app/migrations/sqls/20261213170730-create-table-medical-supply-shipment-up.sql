-- setUpDatabase.ts:402-412 verbatim (CREATE TABLE IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS MedicalSupplyShipment (
		shipment_id SERIAL PRIMARY KEY,
		supply_id INTEGER REFERENCES MedicalSupply(supply_id),
		warehouse_id INTEGER REFERENCES Warehouse(warehouse_id),
		buy_quantity INTEGER NOT NULL,
		quantity INTEGER NOT NULL,
		buy_price DECIMAL(15, 2) NOT NULL,
		expiry_date DATE,
		received_date DATE DEFAULT CURRENT_DATE,
		created_by_user_id INTEGER REFERENCES "User"(user_id)
	);
