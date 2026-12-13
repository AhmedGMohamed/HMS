-- setUpDatabase.ts:213-223 verbatim (CREATE TABLE IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS PatientHistory (
		patient_history_id SERIAL PRIMARY KEY,
		patient_id INTEGER REFERENCES Patient(patient_id),
		bill_id INTEGER REFERENCES Bill(bill_id),
		pricelist_id INTEGER REFERENCES PriceList(pricelist_id),
		leave_reason leave_reason_type,
		quick_check BOOLEAN,
		diagnosis TEXT,
		admission_time TIMESTAMP,
		discharge_time TIMESTAMP
	);
