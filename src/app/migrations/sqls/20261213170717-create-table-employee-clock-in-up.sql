-- setUpDatabase.ts:358-364 verbatim (CREATE TABLE IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS EmployeeClockIn (
		clock_id SERIAL PRIMARY KEY,
		employee_id INTEGER REFERENCES Employee(employee_id) ON DELETE CASCADE,
		clock_in TIMESTAMP NOT NULL,
		clock_out TIMESTAMP,
		pay_deduction DECIMAL(15, 2) DEFAULT 0
	);
