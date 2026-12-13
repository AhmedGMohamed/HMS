-- setUpDatabase.ts:249-255 verbatim (CREATE TABLE IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS PatientNurse (
		patient_id INTEGER REFERENCES Patient(patient_id),
		nurse_id INTEGER REFERENCES Employee(employee_id),
		PRIMARY KEY (patient_id, nurse_id),
		assigned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
		unassigned_at TIMESTAMP DEFAULT NULL
	);
