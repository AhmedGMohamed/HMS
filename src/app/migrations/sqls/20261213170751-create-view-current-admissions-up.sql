-- setUpDatabase.ts:551-587 verbatim; CREATE OR REPLACE
CREATE OR REPLACE VIEW CurrentAdmissions AS
	SELECT p.patient_id,
		p.name as patient_name,
		p.gender,
		p.phone,
		p.payment_type,
		p.insurance_id,
		ic.name as insurance_company_name,
		ph.patient_history_id,
		ph.diagnosis,
		ph.admission_time,
		ph.bill_id,
		b.total_amount,
		b.paid_amount,
		array_agg(DISTINCT e.name) as attending_doctors,
		array_agg(DISTINCT dph.doctor_id) as attending_doctor_ids
	FROM Patient p
		JOIN PatientHistory ph ON p.patient_id = ph.patient_id
		AND ph.discharge_time IS NULL
		LEFT JOIN InsuranceCompany ic ON p.insurance_id = ic.insurance_id
		LEFT JOIN Bill b ON ph.bill_id = b.bill_id
		LEFT JOIN DoctorPatientHistory dph ON ph.patient_history_id = dph.patient_history_id
		LEFT JOIN Employee e ON dph.doctor_id = e.employee_id
	WHERE p.is_active = true
	GROUP BY p.patient_id,
		p.name,
		p.gender,
		p.phone,
		p.payment_type,
		p.insurance_id,
		ic.name,
		ph.patient_history_id,
		ph.diagnosis,
		ph.admission_time,
		ph.bill_id,
		b.total_amount,
		b.paid_amount;
