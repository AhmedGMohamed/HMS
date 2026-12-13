-- setUpDatabase.ts:328-343 verbatim (CREATE TABLE IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS EmployeePayment (
		payment_id SERIAL PRIMARY KEY,
		employee_id INTEGER REFERENCES Employee(employee_id) ON DELETE CASCADE,
		payment_amount DECIMAL(15, 2) NOT NULL,
		extra_payment_type VARCHAR(50),
		-- 'none' | 'per_patient' | 'income'
		payment_type VARCHAR(50) NOT NULL,
		-- 'manual' | 'bonus' | 'overtime' | 'salary' | 'commission' | 'referral'
		percentage_scope percentage_scope,
		extra_amount DECIMAL(15, 2),
		is_paid BOOLEAN DEFAULT false,
		is_void BOOLEAN DEFAULT false,
		issued_timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
		paid_timestamp TIMESTAMP,
		paid_by_user_id INTEGER REFERENCES "User"(user_id)
	);
