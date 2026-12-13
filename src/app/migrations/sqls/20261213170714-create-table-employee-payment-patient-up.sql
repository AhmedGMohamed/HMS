-- setUpDatabase.ts:344-357 verbatim (CREATE TABLE IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS EmployeePaymentPatient (
		payment_patient_id SERIAL PRIMARY KEY,
		payment_id INTEGER REFERENCES EmployeePayment(payment_id) ON DELETE CASCADE,
		patient_id INTEGER REFERENCES Patient(patient_id),
		patient_history_id INTEGER REFERENCES PatientHistory(patient_history_id),
		active_service_id INTEGER REFERENCES ActivePatientService(active_service_id) ON DELETE CASCADE,
		work_date DATE NOT NULL,
		hours_worked DECIMAL(4, 2) NOT NULL,
		payment_amount DECIMAL(15, 2) NOT NULL,
		-- Portion of total payment from this patient
		payment_type VARCHAR(50) NOT NULL,
		-- 'fixed_per_patient', 'percentage_per_patient', 'referral'
		created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
	);
