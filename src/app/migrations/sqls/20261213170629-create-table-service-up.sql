-- setUpDatabase.ts:154-160 verbatim (CREATE TABLE IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS Service (
		service_id SERIAL PRIMARY KEY,
		name VARCHAR(255) NOT NULL,
		auto_renew BOOLEAN DEFAULT false,
		auto_add_on_admission BOOLEAN DEFAULT false,
		service_type service_type NOT NULL
	);
