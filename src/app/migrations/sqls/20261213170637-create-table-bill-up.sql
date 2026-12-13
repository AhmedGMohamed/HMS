-- setUpDatabase.ts:188-212 verbatim (CREATE TABLE + scope ALTER :204-206 + backfill UPDATE :207-210 + column COMMENTs :211-212; owning-table extras)
CREATE TABLE IF NOT EXISTS Bill (
		bill_id SERIAL PRIMARY KEY,
		patient_id INTEGER REFERENCES Patient(patient_id),
		total_amount DECIMAL(15, 2) NOT NULL,
		paid_amount DECIMAL(15, 2) DEFAULT 0,
		discount_type discount_type,
		discount DECIMAL(15, 2) DEFAULT 0,
		administrative_expenses DECIMAL(15, 2) DEFAULT 0,
		medical_tests_amount DECIMAL(15, 2) DEFAULT 0,
		vat_percentage DECIMAL(5, 2),
		vat_scope vat_scope_type,
		generated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
		updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
		issued_by_user_id INTEGER REFERENCES "User"(user_id)
	);
	-- Selective discount/VAT scopes. Declared here as an idempotent ALTER so a fresh install matches an upgraded DB (see the db-migrate migrations under src/app/migrations). Bill.model.recalculateTotal and the reports read these columns.
	ALTER TABLE Bill
		ADD COLUMN IF NOT EXISTS discount_scope JSONB DEFAULT '["services", "drugs", "supplies", "tests"]',
		ADD COLUMN IF NOT EXISTS vat_scope_custom JSONB DEFAULT '["services", "drugs", "supplies", "tests"]';
	UPDATE Bill
	SET discount_scope = '["services", "drugs", "supplies", "tests"]',
		vat_scope_custom = '["services", "drugs", "supplies", "tests"]'
	WHERE discount_scope IS NULL OR vat_scope_custom IS NULL;
	COMMENT ON COLUMN Bill.discount_scope IS 'JSONB array of item types where discount applies: services, drugs, supplies, tests';
	COMMENT ON COLUMN Bill.vat_scope_custom IS 'JSONB array of item types where VAT applies: services, drugs, supplies, tests';
