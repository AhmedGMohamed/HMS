-- setUpDatabase.ts:261-270 verbatim (CREATE TABLE IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS DailyStaffAssignment (
		assignment_id SERIAL PRIMARY KEY,
		employee_id INTEGER REFERENCES Employee(employee_id),
		patient_id INTEGER REFERENCES Patient(patient_id),
		work_date DATE NOT NULL,
		hours_worked DECIMAL(4, 2) DEFAULT 1.0,
		payment_processed BOOLEAN DEFAULT FALSE,
		created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
		UNIQUE(employee_id, patient_id, work_date)
	);
