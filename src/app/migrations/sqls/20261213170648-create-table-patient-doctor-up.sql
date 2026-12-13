-- setUpDatabase.ts:242-248 verbatim (CREATE TABLE IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS PatientDoctor (
		patient_id INTEGER REFERENCES Patient(patient_id),
		doctor_id INTEGER REFERENCES Doctor(doctor_id),
		PRIMARY KEY (patient_id, doctor_id),
		assigned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
		unassigned_at TIMESTAMP DEFAULT NULL
	);
