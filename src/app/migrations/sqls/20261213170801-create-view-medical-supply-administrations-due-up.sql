-- setUpDatabase.ts:727-755 verbatim; CREATE OR REPLACE
CREATE OR REPLACE VIEW MedicalSupplyAdministrationsDue AS
	SELECT msu.usage_id,
		msu.patient_id,
		p.name as patient_name,
		msu.supply_id,
		ms.name as supply_name,
		msu.remaining_quantity,
		msu.last_administered,
		ms.frequency,
		ms.is_obligatory_continuous,
		ms.sale_quantity,
		ph.bill_id,
		COALESCE(
			msu.last_administered + ms.frequency::interval,
			CURRENT_TIMESTAMP
		) as next_administration
	FROM MedicalSupplyUsage msu
		JOIN MedicalSupply ms ON msu.supply_id = ms.supply_id
		JOIN Patient p ON msu.patient_id = p.patient_id
		JOIN PatientHistory ph ON p.patient_id = ph.patient_id
		AND ph.discharge_time IS NULL
	WHERE msu.remaining_quantity > 0
		AND p.is_active = true
		AND ms.is_obligatory_continuous = true
		AND ms.frequency IS NOT NULL
		AND (
			msu.last_administered IS NULL
			OR CURRENT_TIMESTAMP >= msu.last_administered + ms.frequency::interval
		);
