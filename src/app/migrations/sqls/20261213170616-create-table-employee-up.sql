-- setUpDatabase.ts:94-113 verbatim (CREATE TABLE IF NOT EXISTS)
CREATE TABLE IF NOT EXISTS Employee (
		employee_id SERIAL PRIMARY KEY,
		name VARCHAR(255) NOT NULL,
		phone VARCHAR(20),
		is_facility_employee BOOLEAN DEFAULT false,
		is_active BOOLEAN DEFAULT true,
		hire_date DATE NOT NULL,
		employee_type employee_type NOT NULL,
		base_pay DECIMAL(15, 2) DEFAULT 0,
		extra_amount DECIMAL(15, 2) DEFAULT 0,
		extra_payment_type VARCHAR(50),
		--"per_patient" | "income" | "both" | "none"
		per_patient_payment_type VARCHAR(50),
		--"fixed" | "percentage"
		percentage_scope percentage_scope,
		need_clock_in BOOLEAN DEFAULT false,
		shift_type shift_type,
		shift_start_time TIME,
		shift_end_time TIME
	);
