-- setUpDatabase.ts:77-81 verbatim (CREATE TABLE IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS PriceList (
		pricelist_id SERIAL PRIMARY KEY,
		name VARCHAR(255) NOT NULL,
		is_default BOOLEAN DEFAULT false
	);
