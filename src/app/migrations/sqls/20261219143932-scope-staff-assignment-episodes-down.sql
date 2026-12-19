-- DESTRUCTIVE down migration.
--
-- Reverting to the composite-PK history model collapses duplicate episodes
-- per (patient_history_id, staff_id) keeping the lowest id, and drops the
-- surrogate PK plus the assigned_at / unassigned_at timestamps. Episode
-- history beyond the earliest row per pair, and all episode timing, is
-- LOST by this down migration. Only run this when that loss is acceptable.

-- Restore the original CurrentAdmissions view verbatim
-- (20261213170751-create-view-current-admissions-up.sql).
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

-- Collapse duplicate episodes per (patient_history_id, staff_id), keeping
-- the lowest id.
DELETE FROM DoctorPatientHistory a
USING DoctorPatientHistory b
WHERE a.patient_history_id = b.patient_history_id
	AND a.doctor_id = b.doctor_id
	AND a.id > b.id;

DELETE FROM NursePatientHistory a
USING NursePatientHistory b
WHERE a.patient_history_id = b.patient_history_id
	AND a.nurse_id = b.nurse_id
	AND a.id > b.id;

DROP INDEX IF EXISTS uq_doctor_patient_history_open_episode;
DROP INDEX IF EXISTS uq_nurse_patient_history_open_episode;

ALTER TABLE DoctorPatientHistory DROP COLUMN id;
ALTER TABLE DoctorPatientHistory DROP COLUMN assigned_at;
ALTER TABLE DoctorPatientHistory DROP COLUMN unassigned_at;
ALTER TABLE DoctorPatientHistory ADD PRIMARY KEY (patient_history_id, doctor_id);

ALTER TABLE NursePatientHistory DROP COLUMN id;
ALTER TABLE NursePatientHistory DROP COLUMN assigned_at;
ALTER TABLE NursePatientHistory DROP COLUMN unassigned_at;
ALTER TABLE NursePatientHistory ADD PRIMARY KEY (patient_history_id, nurse_id);
