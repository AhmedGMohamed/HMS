-- setUpDatabase.ts:375-381 verbatim (CREATE TABLE IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS AuditLog (
		log_id SERIAL PRIMARY KEY,
		user_id INTEGER REFERENCES "User"(user_id),
		action_type VARCHAR(255) NOT NULL,
		details JSONB,
		timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
	);
