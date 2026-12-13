-- setUpDatabase.ts:237-241 verbatim (CREATE TABLE IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS DoctorPatientHistory (
		patient_history_id INTEGER REFERENCES PatientHistory(patient_history_id),
		doctor_id INTEGER REFERENCES Doctor(doctor_id),
		PRIMARY KEY (patient_history_id, doctor_id)
	);
