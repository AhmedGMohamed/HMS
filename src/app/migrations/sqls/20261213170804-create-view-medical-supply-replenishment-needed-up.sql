-- setUpDatabase.ts:757-774 verbatim; CREATE OR REPLACE
CREATE OR REPLACE VIEW MedicalSupplyReplenishmentNeeded AS
	SELECT msu.usage_id,
		msu.patient_id,
		p.name as patient_name,
		msu.supply_id,
		ms.name as supply_name,
		msu.remaining_quantity,
		ms.sale_quantity,
		ms.is_obligatory_continuous,
		ph.bill_id
	FROM MedicalSupplyUsage msu
		JOIN MedicalSupply ms ON msu.supply_id = ms.supply_id
		JOIN Patient p ON msu.patient_id = p.patient_id
		JOIN PatientHistory ph ON p.patient_id = ph.patient_id
		AND ph.discharge_time IS NULL
	WHERE msu.remaining_quantity <= 0
		AND p.is_active = true
		AND ms.is_obligatory_continuous = true;
