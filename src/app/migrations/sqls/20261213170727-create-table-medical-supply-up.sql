-- setUpDatabase.ts:390-400 verbatim (CREATE TABLE IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS MedicalSupply (
		supply_id SERIAL PRIMARY KEY,
		name VARCHAR(255) NOT NULL,
		manufacturer VARCHAR(255),
		provider VARCHAR(255),
		is_obligatory_continuous BOOLEAN DEFAULT false,
		sale_quantity INTEGER NOT NULL,
		frequency INTERVAL,
		min_stock_alert INTEGER,
		created_by_user_id INTEGER REFERENCES "User"(user_id)
	);
