-- setUpDatabase.ts:256-260 verbatim (CREATE TABLE IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS NursePatientHistory (
		patient_history_id INTEGER REFERENCES PatientHistory(patient_history_id),
		nurse_id INTEGER REFERENCES Employee(employee_id),
		PRIMARY KEY (patient_history_id, nurse_id)
	);
