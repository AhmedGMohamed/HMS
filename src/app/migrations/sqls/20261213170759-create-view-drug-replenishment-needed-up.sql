-- setUpDatabase.ts:681-698 verbatim; CREATE OR REPLACE
CREATE OR REPLACE VIEW DrugReplenishmentNeeded AS
	SELECT du.usage_id,
		du.patient_id,
		p.name as patient_name,
		du.drug_id,
		dc.name as drug_name,
		du.remaining_quantity,
		dc.sale_quantity,
		dc.is_obligatory_continuous,
		ph.bill_id
	FROM DrugUsage du
		JOIN DrugCard dc ON du.drug_id = dc.drug_id
		JOIN Patient p ON du.patient_id = p.patient_id
		JOIN PatientHistory ph ON p.patient_id = ph.patient_id
		AND ph.discharge_time IS NULL
	WHERE du.remaining_quantity <= 0
		AND p.is_active = true
		AND dc.is_obligatory_continuous = true;
