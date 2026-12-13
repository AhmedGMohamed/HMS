-- setUpDatabase.ts:414-422 verbatim (CREATE TABLE IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS MedicalSupplyTransaction (
		transaction_id SERIAL PRIMARY KEY,
		shipment_id INTEGER REFERENCES MedicalSupplyShipment(shipment_id),
		transaction_type transaction_type NOT NULL,
		quantity INTEGER NOT NULL,
		price DECIMAL(15, 2) NOT NULL,
		timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
		created_by_user_id INTEGER REFERENCES "User"(user_id)
	);
