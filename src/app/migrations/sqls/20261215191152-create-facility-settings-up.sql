-- Facility branding singleton. One facility per deployment/schema (tenant
-- separation is schema-per-tenant at nginx), so the singleton is pinned by a
-- CHECK instead of any tenant column.
CREATE TABLE IF NOT EXISTS FacilitySettings (
	facility_id INTEGER PRIMARY KEY DEFAULT 1 CHECK (facility_id = 1),
	name_en VARCHAR(255),
	name_ar VARCHAR(255),
	phone VARCHAR(64),
	address VARCHAR(512),
	tax_registration_no VARCHAR(128),
	logo_path TEXT,
	logo_updated_at TIMESTAMP,
	updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
	updated_by INTEGER REFERENCES "User"(user_id)
);

COMMENT ON TABLE FacilitySettings IS 'Singleton facility branding (id pinned to 1). NULL branding fields = unconfigured: UI/PDFs keep the legacy HealthCore presentation.';

-- Per-report PDF chrome. 'default' is the shared base; report-type rows
-- inherit (header|footer)_config = NULL from it. enabled = FALSE forces the
-- legacy chrome for that row regardless of configs.
CREATE TABLE IF NOT EXISTS PdfReportSettings (
	report_type VARCHAR(64) PRIMARY KEY,
	enabled BOOLEAN NOT NULL DEFAULT TRUE,
	header_config JSONB,
	footer_config JSONB,
	updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
	updated_by INTEGER REFERENCES "User"(user_id),
	CONSTRAINT pdf_report_settings_known_type CHECK (
		report_type IN (
			'default',
			'patient_bill',
			'vault_report',
			'insurance_company_report',
			'insurance_patient_report',
			'statistics_report',
			'patient_report',
			'patient_detail_report',
			'nurse_report',
			'doctor_report',
			'employee_payments_report',
			'clock_in_report'
		)
	)
);

COMMENT ON COLUMN PdfReportSettings.header_config IS 'NULL = inherit default. Shape: {"show_logo": bool, "show_name": bool, "show_facility_info": bool} (snake_case keys on purpose: renderer toSnake/toCamel symmetry).';
COMMENT ON COLUMN PdfReportSettings.footer_config IS 'NULL = inherit default. Shape: {"zones": [{"position": "left|center|right", "wording": string, "show_signature_line": bool, "name_title": string|null, "show_date": bool} x3]}';

INSERT INTO PdfReportSettings (report_type, enabled) VALUES
	('default', TRUE),
	('patient_bill', TRUE),
	('vault_report', TRUE),
	('insurance_company_report', TRUE),
	('insurance_patient_report', TRUE),
	('statistics_report', TRUE),
	('patient_report', TRUE),
	('patient_detail_report', TRUE),
	('nurse_report', TRUE),
	('doctor_report', TRUE),
	('employee_payments_report', TRUE),
	('clock_in_report', TRUE)
ON CONFLICT (report_type) DO NOTHING;
