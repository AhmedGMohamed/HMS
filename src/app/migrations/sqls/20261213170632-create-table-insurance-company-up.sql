-- setUpDatabase.ts:162-168 verbatim (CREATE TABLE IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS InsuranceCompany (
		insurance_id SERIAL PRIMARY KEY,
		name VARCHAR(255) NOT NULL,
		contact_info TEXT,
		pricelist_id INTEGER REFERENCES PriceList(pricelist_id),
		last_cleared_date DATE DEFAULT CURRENT_DATE
	);
