-- setUpDatabase.ts:481-549 verbatim (50 CREATE INDEX IF NOT EXISTS; excludes inline idx_drug_transaction_patient owned by #24)
CREATE INDEX IF NOT EXISTS idx_patient_name ON Patient(name);
	CREATE INDEX IF NOT EXISTS idx_drug_name ON DrugCard(name);
	CREATE INDEX IF NOT EXISTS idx_bill_date ON Bill(generated_at);
	CREATE INDEX IF NOT EXISTS idx_employee_hire_date ON Employee(hire_date);
	-- Additional database schema updates for enhanced patient management
	-- Add indexes for better performance on patient queries
	CREATE INDEX IF NOT EXISTS idx_patient_active ON Patient(is_active);
	CREATE INDEX IF NOT EXISTS idx_patient_payment_type ON Patient(payment_type);
	CREATE INDEX IF NOT EXISTS idx_patient_insurance ON Patient(insurance_id);
	CREATE INDEX IF NOT EXISTS idx_patient_referring_doctor ON Patient(referring_doctor_id);
	-- Add indexes for patient history queries
	CREATE INDEX IF NOT EXISTS idx_patient_history_patient ON PatientHistory(patient_id);
	CREATE INDEX IF NOT EXISTS idx_patient_history_admission ON PatientHistory(admission_time);
	CREATE INDEX IF NOT EXISTS idx_patient_history_discharge ON PatientHistory(discharge_time);
	CREATE INDEX IF NOT EXISTS idx_patient_history_active ON PatientHistory(patient_id, discharge_time)
	WHERE discharge_time IS NULL;
	-- Add indexes for bill queries
	CREATE INDEX IF NOT EXISTS idx_bill_patient ON Bill(patient_id);
	CREATE INDEX IF NOT EXISTS idx_bill_generated ON Bill(generated_at);
	CREATE INDEX IF NOT EXISTS idx_bill_detail_bill ON BillDetail(bill_id);
	CREATE INDEX IF NOT EXISTS idx_bill_detail_service ON BillDetail(service_id);
	CREATE INDEX IF NOT EXISTS idx_bill_detail_drug ON BillDetail(drug_shipment_id);
	-- Add indexes for active patient services
	CREATE INDEX IF NOT EXISTS idx_active_patient_service_patient ON ActivePatientService(patient_id);
	CREATE INDEX IF NOT EXISTS idx_active_patient_service_active ON ActivePatientService(patient_id, is_active)
	WHERE is_active = true;
	CREATE INDEX IF NOT EXISTS idx_active_patient_service_service ON ActivePatientService(service_id);
	-- Add indexes for drug usage tracking
	CREATE INDEX IF NOT EXISTS idx_drug_usage_patient ON DrugUsage(patient_id);
	CREATE INDEX IF NOT EXISTS idx_drug_usage_drug ON DrugUsage(drug_id);
	CREATE INDEX IF NOT EXISTS idx_drug_usage_remaining ON DrugUsage(remaining_quantity)
	WHERE remaining_quantity > 0;
	CREATE INDEX IF NOT EXISTS idx_drug_usage_administered ON DrugUsage(last_administered);
	-- Add indexes for doctor patient history
	CREATE INDEX IF NOT EXISTS idx_doctor_patient_history_patient ON DoctorPatientHistory(patient_history_id);
	CREATE INDEX IF NOT EXISTS idx_doctor_patient_history_doctor ON DoctorPatientHistory(doctor_id);
	CREATE INDEX IF NOT EXISTS idx_daily_staff_assignment_date ON DailyStaffAssignment(work_date, payment_processed);
	CREATE INDEX IF NOT EXISTS idx_daily_staff_assignment_employee ON DailyStaffAssignment(employee_id, work_date);
	-- Add indexes for employee patient payments
	CREATE INDEX IF NOT EXISTS idx_employee_payment_patient_payment ON EmployeePaymentPatient(payment_id);
	CREATE INDEX IF NOT EXISTS idx_employee_payment_patient_employee_date ON EmployeePaymentPatient(payment_id, work_date);
	CREATE INDEX IF NOT EXISTS idx_employee_payment_patient_patient ON EmployeePaymentPatient(patient_id);
	CREATE INDEX IF NOT EXISTS idx_employee_payment_patient_service ON EmployeePaymentPatient(active_service_id);
	-- Create indexes for Medical Supplies
	CREATE INDEX IF NOT EXISTS idx_medical_supply_name ON MedicalSupply(name);
	CREATE INDEX IF NOT EXISTS idx_medical_supply_usage_patient ON MedicalSupplyUsage(patient_id);
	CREATE INDEX IF NOT EXISTS idx_medical_supply_usage_supply ON MedicalSupplyUsage(supply_id);
	CREATE INDEX IF NOT EXISTS idx_medical_supply_usage_remaining ON MedicalSupplyUsage(remaining_quantity)
	WHERE remaining_quantity > 0;
	CREATE INDEX IF NOT EXISTS idx_medical_supply_usage_administered ON MedicalSupplyUsage(last_administered);
	CREATE INDEX IF NOT EXISTS idx_medical_supply_usage_transaction ON MedicalSupplyUsage(transaction_id);
	CREATE INDEX IF NOT EXISTS idx_medical_supply_transaction_timestamp ON MedicalSupplyTransaction(timestamp);
	CREATE INDEX IF NOT EXISTS idx_medical_supply_transaction_shipment ON MedicalSupplyTransaction(shipment_id);
	CREATE INDEX IF NOT EXISTS idx_bill_detail_medical_supply ON BillDetail(medical_supply_shipment_id);
	-- Create indexes for DoctorServicePrice
	CREATE INDEX IF NOT EXISTS idx_doctor_service_price_doctor ON DoctorServicePrice(doctor_id);
	CREATE INDEX IF NOT EXISTS idx_doctor_service_price_service ON DoctorServicePrice(service_id);
	-- Reports (Phase 6.11): payroll + clock-in range scans. Part of the db-migrate migrations under src/app/migrations — keep initDB and the migrations in sync.
	CREATE INDEX IF NOT EXISTS idx_employee_payment_employee_issued
		ON EmployeePayment(employee_id, issued_timestamp) WHERE is_void = false;
	CREATE INDEX IF NOT EXISTS idx_employee_clock_in_employee_clock_in
		ON EmployeeClockIn(employee_id, clock_in);
	CREATE INDEX IF NOT EXISTS idx_employee_clock_in_deduction
		ON EmployeeClockIn(employee_id, clock_in) WHERE pay_deduction > 0;
	CREATE INDEX IF NOT EXISTS idx_employee_need_clock_in
		ON Employee(need_clock_in, is_active);
	CREATE INDEX IF NOT EXISTS idx_user_role_id   ON "User"(role_id);
	CREATE INDEX IF NOT EXISTS idx_user_is_active ON "User"(is_active);
	CREATE INDEX IF NOT EXISTS idx_user_is_system ON "User"(is_system);
