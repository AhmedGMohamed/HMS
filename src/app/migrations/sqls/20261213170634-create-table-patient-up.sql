-- setUpDatabase.ts:169-187 verbatim (CREATE TABLE IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS Patient (
		patient_id SERIAL PRIMARY KEY,
		name VARCHAR(255) NOT NULL,
		national_id VARCHAR(255) UNIQUE,
		gender gender_type,
		phone VARCHAR(20),
		address TEXT,
		payment_type payment_type NOT NULL,
		insurance_id INTEGER REFERENCES InsuranceCompany(insurance_id),
		insurance_form_id VARCHAR(255),
		insurance_card_id VARCHAR(255),
		pricelist_id INTEGER REFERENCES PriceList(pricelist_id) DEFAULT get_default_pricelist_id(),
		guardian_info JSONB,
		quick_check BOOLEAN DEFAULT false,
		is_active BOOLEAN DEFAULT true,
		registration_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
		referring_doctor_id INTEGER REFERENCES Doctor(doctor_id),
		created_by_user_id INTEGER REFERENCES "User"(user_id)
	);
