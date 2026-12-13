-- setUpDatabase.ts:283-294 verbatim (CREATE TABLE + inline index idx_drug_transaction_patient :293-294; owning-table extra)
CREATE TABLE IF NOT EXISTS DrugTransaction (
		transaction_id SERIAL PRIMARY KEY,
		shipment_id INTEGER REFERENCES DrugShipment(shipment_id),
		transaction_type transaction_type NOT NULL,
		quantity INTEGER NOT NULL,
		price DECIMAL(15, 2) NOT NULL,
		timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
		created_by_user_id INTEGER REFERENCES "User"(user_id),
		patient_id INTEGER REFERENCES Patient(patient_id)
	);
	CREATE INDEX IF NOT EXISTS idx_drug_transaction_patient
		ON DrugTransaction(patient_id);
