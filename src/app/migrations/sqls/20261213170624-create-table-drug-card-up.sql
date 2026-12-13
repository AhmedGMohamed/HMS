-- setUpDatabase.ts:129-141 verbatim (CREATE TABLE IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS DrugCard (
		drug_id SERIAL PRIMARY KEY,
		name VARCHAR(255) NOT NULL,
		manufacturer VARCHAR(255),
		provider VARCHAR(255),
		is_obligatory_continuous BOOLEAN DEFAULT false,
		sale_quantity INTEGER NOT NULL,
		frequency INTERVAL,
		min_stock_alert INTEGER,
		max_days_expiry_alert INTEGER,
		unit_conversion JSONB NOT NULL,
		created_by_user_id INTEGER REFERENCES "User"(user_id)
	);
