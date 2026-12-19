-- Admission-scoped, timestamped staff-assignment episodes.
--
-- DoctorPatientHistory / NursePatientHistory become episode tables: one row
-- per assignment episode (admission, staff member), with a SERIAL surrogate
-- PK, assigned_at written at assign time and unassigned_at written at
-- unassign/discharge. The live tables (PatientDoctor / PatientNurse)
-- represent ONLY open episodes from now on.
--
-- Backfill is APROXIMATE (documented): pre-existing history rows carry no
-- timestamps, so
--   (a) assigned_at <- the matching open live row's assigned_at when the
--       admission is still open (legacy live rows that never got a history
--       row -- e.g. the old admit path -- first gain their missing open
--       episode so they are not lost when episodes become the source of
--       truth);
--   (b) any remaining assigned_at <- PatientHistory.admission_time;
--   (c) unassigned_at <- PatientHistory.discharge_time for closed
--       admissions, else NULL.
-- Existing history rows are never deleted or re-attributed.

-- DoctorPatientHistory ------------------------------------------------------
ALTER TABLE DoctorPatientHistory DROP CONSTRAINT IF EXISTS doctorpatienthistory_pkey;
ALTER TABLE DoctorPatientHistory ADD COLUMN IF NOT EXISTS id SERIAL;
ALTER TABLE DoctorPatientHistory ADD COLUMN IF NOT EXISTS assigned_at TIMESTAMP;
ALTER TABLE DoctorPatientHistory ADD COLUMN IF NOT EXISTS unassigned_at TIMESTAMP;
DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint
		WHERE conrelid = 'doctorpatienthistory'::regclass AND contype = 'p'
	) THEN
		ALTER TABLE DoctorPatientHistory ADD PRIMARY KEY (id);
	END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS uq_doctor_patient_history_open_episode
	ON DoctorPatientHistory (patient_history_id, doctor_id)
	WHERE unassigned_at IS NULL;

-- NursePatientHistory -------------------------------------------------------
ALTER TABLE NursePatientHistory DROP CONSTRAINT IF EXISTS nursepatienthistory_pkey;
ALTER TABLE NursePatientHistory ADD COLUMN IF NOT EXISTS id SERIAL;
ALTER TABLE NursePatientHistory ADD COLUMN IF NOT EXISTS assigned_at TIMESTAMP;
ALTER TABLE NursePatientHistory ADD COLUMN IF NOT EXISTS unassigned_at TIMESTAMP;
DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint
		WHERE conrelid = 'nursepatienthistory'::regclass AND contype = 'p'
	) THEN
		ALTER TABLE NursePatientHistory ADD PRIMARY KEY (id);
	END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS uq_nurse_patient_history_open_episode
	ON NursePatientHistory (patient_history_id, nurse_id)
	WHERE unassigned_at IS NULL;

-- Completion of backfill step (a): open live assignments that never got a
-- history episode gain one, carrying the live row's assigned_at.
INSERT INTO DoctorPatientHistory (patient_history_id, doctor_id, assigned_at)
SELECT ph.patient_history_id, pd.doctor_id, pd.assigned_at
FROM PatientDoctor pd
JOIN PatientHistory ph
	ON ph.patient_id = pd.patient_id AND ph.discharge_time IS NULL
WHERE pd.unassigned_at IS NULL
	AND NOT EXISTS (
		SELECT 1 FROM DoctorPatientHistory dph
		WHERE dph.patient_history_id = ph.patient_history_id
			AND dph.doctor_id = pd.doctor_id
			AND dph.unassigned_at IS NULL
	);

INSERT INTO NursePatientHistory (patient_history_id, nurse_id, assigned_at)
SELECT ph.patient_history_id, pn.nurse_id, pn.assigned_at
FROM PatientNurse pn
JOIN PatientHistory ph
	ON ph.patient_id = pn.patient_id AND ph.discharge_time IS NULL
WHERE pn.unassigned_at IS NULL
	AND NOT EXISTS (
		SELECT 1 FROM NursePatientHistory nph
		WHERE nph.patient_history_id = ph.patient_history_id
			AND nph.nurse_id = pn.nurse_id
			AND nph.unassigned_at IS NULL
	);

-- Backfill (a): assigned_at <- matching open live row's assigned_at.
UPDATE DoctorPatientHistory dph
SET assigned_at = pd.assigned_at
FROM PatientHistory ph, PatientDoctor pd
WHERE ph.patient_history_id = dph.patient_history_id
	AND pd.patient_id = ph.patient_id AND pd.unassigned_at IS NULL
	AND pd.doctor_id = dph.doctor_id
	AND ph.discharge_time IS NULL
	AND dph.assigned_at IS NULL;

UPDATE NursePatientHistory nph
SET assigned_at = pn.assigned_at
FROM PatientHistory ph, PatientNurse pn
WHERE ph.patient_history_id = nph.patient_history_id
	AND pn.patient_id = ph.patient_id AND pn.unassigned_at IS NULL
	AND pn.nurse_id = nph.nurse_id
	AND ph.discharge_time IS NULL
	AND nph.assigned_at IS NULL;

-- Backfill (b): remaining assigned_at <- admission_time.
UPDATE DoctorPatientHistory dph
SET assigned_at = ph.admission_time
FROM PatientHistory ph
WHERE ph.patient_history_id = dph.patient_history_id
	AND dph.assigned_at IS NULL;

UPDATE NursePatientHistory nph
SET assigned_at = ph.admission_time
FROM PatientHistory ph
WHERE ph.patient_history_id = nph.patient_history_id
	AND nph.assigned_at IS NULL;

-- Backfill (c): unassigned_at <- discharge_time for closed admissions.
UPDATE DoctorPatientHistory dph
SET unassigned_at = ph.discharge_time
FROM PatientHistory ph
WHERE ph.patient_history_id = dph.patient_history_id
	AND ph.discharge_time IS NOT NULL;

UPDATE NursePatientHistory nph
SET unassigned_at = ph.discharge_time
FROM PatientHistory ph
WHERE ph.patient_history_id = nph.patient_history_id
	AND ph.discharge_time IS NOT NULL;

-- Closed live episodes are superseded by their history rows; live tables
-- represent only open episodes now.
DELETE FROM PatientDoctor WHERE unassigned_at IS NOT NULL;
DELETE FROM PatientNurse WHERE unassigned_at IS NOT NULL;

-- CurrentAdmissions: only open doctor episodes count as currently attending.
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
		AND dph.unassigned_at IS NULL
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
