-- setUpDatabase.ts:295-303 verbatim (CREATE TABLE IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS DrugUsage (
		usage_id SERIAL PRIMARY KEY,
		patient_id INTEGER REFERENCES Patient(patient_id),
		drug_id INTEGER REFERENCES DrugCard(drug_id),
		transaction_id INTEGER REFERENCES DrugTransaction(transaction_id),
		patient_history_id INTEGER REFERENCES PatientHistory(patient_history_id),
		remaining_quantity INTEGER NOT NULL,
		last_administered TIMESTAMP
	);
