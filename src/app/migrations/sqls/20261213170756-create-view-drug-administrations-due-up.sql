-- setUpDatabase.ts:651-679 verbatim; CREATE OR REPLACE
CREATE OR REPLACE VIEW DrugAdministrationsDue AS
	SELECT du.usage_id,
		du.patient_id,
		p.name as patient_name,
		du.drug_id,
		dc.name as drug_name,
		du.remaining_quantity,
		du.last_administered,
		dc.frequency,
		dc.is_obligatory_continuous,
		dc.sale_quantity,
		ph.bill_id,
		COALESCE(
			du.last_administered + dc.frequency::interval,
			CURRENT_TIMESTAMP
		) as next_administration
	FROM DrugUsage du
		JOIN DrugCard dc ON du.drug_id = dc.drug_id
		JOIN Patient p ON du.patient_id = p.patient_id
		JOIN PatientHistory ph ON p.patient_id = ph.patient_id
		AND ph.discharge_time IS NULL
	WHERE du.remaining_quantity > 0
		AND p.is_active = true
		AND dc.is_obligatory_continuous = true
		AND dc.frequency IS NOT NULL
		AND (
			du.last_administered IS NULL
			OR CURRENT_TIMESTAMP >= du.last_administered + dc.frequency::interval
		);
