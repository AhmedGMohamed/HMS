-- setUpDatabase.ts:56-60 verbatim (CREATE TABLE IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS Permission (
		permission_id SERIAL PRIMARY KEY,
		feature_name VARCHAR(255) NOT NULL,
		description TEXT
	);
