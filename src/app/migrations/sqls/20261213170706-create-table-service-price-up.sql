-- setUpDatabase.ts:309-318 verbatim (CREATE TABLE IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS ServicePrice (
		service_price_id SERIAL,
		service_id INTEGER REFERENCES Service(service_id) ON DELETE CASCADE,
		pricelist_id INTEGER REFERENCES PriceList(pricelist_id) ON DELETE CASCADE,
		price DECIMAL(15, 2) NOT NULL,
		requires_prepayment BOOLEAN DEFAULT false,
		prepayment_type prepayment_type,
		prepayment_amount DECIMAL(15, 2),
		PRIMARY KEY (service_id, pricelist_id)
	);
