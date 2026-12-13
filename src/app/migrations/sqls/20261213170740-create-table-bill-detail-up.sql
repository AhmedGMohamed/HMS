-- setUpDatabase.ts:271-282 + :444-470 verbatim (CREATE TABLE at E2 position #40 + ADD COLUMN medical_supply_shipment_id + precedented billdetail_check DROP/ADD)
CREATE TABLE IF NOT EXISTS BillDetail (
		bill_detail_id SERIAL PRIMARY KEY,
		bill_id INTEGER REFERENCES Bill(bill_id),
		active_service_id INTEGER REFERENCES ActivePatientService(active_service_id),
		service_id INTEGER REFERENCES Service(service_id),
		drug_shipment_id INTEGER REFERENCES DrugShipment(shipment_id),
		quantity INTEGER NOT NULL,
		unit_price DECIMAL(15, 2) NOT NULL,
		charge_type VARCHAR(50),
		sale_type sale_type NOT NULL,
		generated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
	);
	ALTER TABLE BillDetail
	ADD COLUMN IF NOT EXISTS medical_supply_shipment_id INTEGER REFERENCES MedicalSupplyShipment(shipment_id);
	-- Drop the existing CHECK constraint on BillDetail
	ALTER TABLE BillDetail DROP CONSTRAINT IF EXISTS billdetail_check;
	ALTER TABLE BillDetail DROP CONSTRAINT IF EXISTS billdetail_generated_at_check;
	-- Add updated CHECK constraint to include medical supplies
	ALTER TABLE BillDetail
	ADD CONSTRAINT billdetail_check CHECK (
			(
				service_id IS NOT NULL
				AND active_service_id IS NOT NULL
				AND drug_shipment_id IS NULL
				AND medical_supply_shipment_id IS NULL
			)
			OR (
				service_id IS NULL
				AND active_service_id IS NULL
				AND drug_shipment_id IS NOT NULL
				AND medical_supply_shipment_id IS NULL
			)
			OR (
				service_id IS NULL
				AND active_service_id IS NULL
				AND drug_shipment_id IS NULL
				AND medical_supply_shipment_id IS NOT NULL
			)
		);
