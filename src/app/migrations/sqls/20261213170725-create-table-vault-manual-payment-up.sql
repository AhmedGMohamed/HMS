-- setUpDatabase.ts:382-388 verbatim (CREATE TABLE IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS VaultManualPayment (
		payment_id SERIAL PRIMARY KEY,
		payment_amount DECIMAL(15, 2) NOT NULL,
		payment_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
		payment_type vault_manual_payment_type NOT NULL,
		description TEXT
	);
