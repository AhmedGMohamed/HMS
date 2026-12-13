-- setUpDatabase.ts:114-122 verbatim (CREATE TABLE IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS Doctor (
		doctor_id SERIAL PRIMARY KEY REFERENCES Employee(employee_id),
		doctor_type doctor_type NOT NULL,
		is_active BOOLEAN DEFAULT true,
		daily_pay DECIMAL(15, 2),
		per_patient_pay DECIMAL(15, 2),
		payment_calculation payment_calculation,
		referral_bonus DECIMAL(15, 2)
	);
