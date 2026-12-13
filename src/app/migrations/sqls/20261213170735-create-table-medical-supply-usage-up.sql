-- setUpDatabase.ts:424-432 verbatim (CREATE TABLE IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS MedicalSupplyUsage (
		usage_id SERIAL PRIMARY KEY,
		patient_id INTEGER REFERENCES Patient(patient_id),
		supply_id INTEGER REFERENCES MedicalSupply(supply_id),
		transaction_id INTEGER REFERENCES MedicalSupplyTransaction(transaction_id),
		patient_history_id INTEGER REFERENCES PatientHistory(patient_history_id),
		remaining_quantity INTEGER NOT NULL,
		last_administered TIMESTAMP
	);
