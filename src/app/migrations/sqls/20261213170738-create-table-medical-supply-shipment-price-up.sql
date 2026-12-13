-- setUpDatabase.ts:434-442 verbatim (CREATE TABLE IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS MedicalSupplyShipmentPrice (
		shipment_id INTEGER REFERENCES MedicalSupplyShipment(shipment_id) ON DELETE CASCADE,
		pricelist_id INTEGER REFERENCES PriceList(pricelist_id) ON DELETE CASCADE,
		price DECIMAL(15, 2) NOT NULL,
		requires_prepayment BOOLEAN DEFAULT false,
		prepayment_type prepayment_type,
		prepayment_amount DECIMAL(15, 2),
		PRIMARY KEY (shipment_id, pricelist_id)
	);
