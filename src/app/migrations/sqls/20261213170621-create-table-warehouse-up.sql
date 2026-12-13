-- setUpDatabase.ts:124-128 verbatim (CREATE TABLE IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS Warehouse (
		warehouse_id SERIAL PRIMARY KEY,
		name VARCHAR(255) NOT NULL,
		location TEXT NOT NULL
	);
