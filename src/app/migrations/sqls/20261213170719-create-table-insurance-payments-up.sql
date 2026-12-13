-- setUpDatabase.ts:365-373 verbatim (CREATE TABLE IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS InsurancePayments (
		payment_id SERIAL PRIMARY KEY,
		insurance_id INTEGER REFERENCES InsuranceCompany(insurance_id),
		payment_amount DECIMAL(15, 2) NOT NULL,
		payment_from DATE NOT NULL,
		payment_to DATE NOT NULL,
		added_by_user_id INTEGER REFERENCES "User"(user_id),
		issued_timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
	);
